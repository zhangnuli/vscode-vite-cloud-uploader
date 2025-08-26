/**
 * 统一的消息管理器
 * 处理VSCode通知、WebView消息传递和错误处理
 */

import * as vscode from 'vscode';

export interface MessageOptions {
    message: string;
    type: 'info' | 'warning' | 'error' | 'success';
    actions?: string[];
    timeout?: number;
}

export interface WebViewMessage {
    command: string;
    data?: any;
    messageId?: string;
}

export class MessageManager {
    private static instance: MessageManager;
    private webview?: vscode.Webview;
    private messageQueue: WebViewMessage[] = [];
    private webviewReady = false;
    private messageHandlers = new Map<string, Function>();
    private pendingMessages = new Map<string, { resolve: Function, reject: Function, timeout: NodeJS.Timeout }>();

    static getInstance(): MessageManager {
        if (!this.instance) {
            this.instance = new MessageManager();
        }
        return this.instance;
    }

    /**
     * 设置WebView实例
     */
    setWebView(webview: vscode.Webview): void {
        this.webview = webview;
        this.setupWebViewMessageListener();
    }

    /**
     * 标记WebView为就绪状态
     */
    markWebViewReady(): void {
        this.webviewReady = true;
        this.flushMessageQueue();
    }

    /**
     * 显示VSCode通知消息
     */
    showMessage(options: MessageOptions): Thenable<string | undefined> {
        const { message, type, actions = [] } = options;

        switch (type) {
            case 'info':
            case 'success':
                return vscode.window.showInformationMessage(message, ...actions);
            case 'warning':
                return vscode.window.showWarningMessage(message, ...actions);
            case 'error':
                return vscode.window.showErrorMessage(message, ...actions);
            default:
                return vscode.window.showInformationMessage(message, ...actions);
        }
    }

    /**
     * 显示进度条
     */
    showProgress<T>(
        title: string,
        task: (progress: vscode.Progress<{ message?: string; increment?: number }>) => Promise<T>
    ): Thenable<T> {
        return vscode.window.withProgress({
            location: vscode.ProgressLocation.Notification,
            title,
            cancellable: false
        }, task);
    }

    /**
     * 安全地发送消息到WebView
     */
    async postToWebView(message: WebViewMessage): Promise<boolean> {
        if (!this.webview) {
            console.error('WebView not initialized');
            return false;
        }

        // 如果WebView未就绪，加入队列
        if (!this.webviewReady) {
            this.messageQueue.push(message);
            return true;
        }

        try {
            await this.webview.postMessage(message);
            return true;
        } catch (error) {
            console.error('Failed to post message to WebView:', error);
            return false;
        }
    }

    /**
     * 发送消息到WebView并等待响应
     */
    async postAndWaitForResponse(message: WebViewMessage, timeout = 10000): Promise<any> {
        const messageId = this.generateMessageId();
        message.messageId = messageId;

        return new Promise((resolve, reject) => {
            // 设置超时
            const timeoutHandle = setTimeout(() => {
                this.pendingMessages.delete(messageId);
                reject(new Error('WebView message timeout'));
            }, timeout);

            // 存储回调
            this.pendingMessages.set(messageId, {
                resolve,
                reject,
                timeout: timeoutHandle
            });

            // 发送消息
            this.postToWebView(message).then(sent => {
                if (!sent) {
                    this.pendingMessages.delete(messageId);
                    clearTimeout(timeoutHandle);
                    reject(new Error('Failed to send message to WebView'));
                }
            });
        });
    }

    /**
     * 注册消息处理器
     */
    registerMessageHandler(command: string, handler: (data: any) => void): void {
        this.messageHandlers.set(command, handler);
    }

    /**
     * 显示WebView中的消息
     */
    async showWebViewMessage(message: string, type: 'info' | 'warning' | 'error' | 'success' = 'info'): Promise<void> {
        await this.postToWebView({
            command: 'showMessage',
            data: { message, type }
        });
    }

    /**
     * 清理资源
     */
    dispose(): void {
        // 清理待处理的消息
        for (const [messageId, pending] of this.pendingMessages) {
            clearTimeout(pending.timeout);
            pending.reject(new Error('MessageManager disposed'));
        }
        this.pendingMessages.clear();
        this.messageQueue = [];
        this.messageHandlers.clear();
        this.webview = undefined;
        this.webviewReady = false;
    }

    /**
     * 设置WebView消息监听器
     */
    private setupWebViewMessageListener(): void {
        if (!this.webview) return;

        this.webview.onDidReceiveMessage((message: any) => {
            console.log('Received message from WebView:', message);

            // 处理响应消息
            if (message.messageId && this.pendingMessages.has(message.messageId)) {
                const pending = this.pendingMessages.get(message.messageId)!;
                clearTimeout(pending.timeout);
                this.pendingMessages.delete(message.messageId);
                
                if (message.error) {
                    pending.reject(new Error(message.error));
                } else {
                    pending.resolve(message.data);
                }
                return;
            }

            // 处理命令消息
            if (message.command) {
                // WebView就绪信号
                if (message.command === 'webviewReady') {
                    this.markWebViewReady();
                    return;
                }

                // 调用注册的处理器
                const handler = this.messageHandlers.get(message.command);
                if (handler) {
                    try {
                        handler(message.data || message);
                    } catch (error) {
                        console.error(`Error in message handler for command ${message.command}:`, error);
                    }
                } else {
                    console.warn(`No handler registered for command: ${message.command}`);
                }
            }
        });
    }

    /**
     * 清空消息队列
     */
    private flushMessageQueue(): void {
        while (this.messageQueue.length > 0) {
            const message = this.messageQueue.shift()!;
            this.postToWebView(message);
        }
    }

    /**
     * 生成消息ID
     */
    private generateMessageId(): string {
        return `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }
}

// 导出单例实例
export const messageManager = MessageManager.getInstance();