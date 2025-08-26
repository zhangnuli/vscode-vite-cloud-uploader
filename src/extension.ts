/**
 * VSCode Vite Cloud Uploader Extension
 * 为vite-upload-assets-oss插件提供可视化配置界面
 */

import * as vscode from 'vscode';
import { ConfigWebviewProvider } from './webview/ConfigWebviewProvider';
import { StatusTreeDataProvider } from './providers/StatusTreeDataProvider';
import { LogsTreeDataProvider } from './providers/LogsTreeDataProvider';
import { CloudConnectionTester } from './utils/CloudConnectionTester';
import { ViteConfigDetector } from './utils/ViteConfigDetector';

let configWebviewProvider: ConfigWebviewProvider;
let statusProvider: StatusTreeDataProvider;
let logsProvider: LogsTreeDataProvider;

export function activate(context: vscode.ExtensionContext) {
    console.log('Vite Cloud Uploader extension is now active!');

    // 初始化提供程序
    configWebviewProvider = new ConfigWebviewProvider(context);
    statusProvider = new StatusTreeDataProvider();
    logsProvider = new LogsTreeDataProvider();

    // 注册Webview提供程序
    const configView = vscode.window.registerWebviewViewProvider(
        'viteCloudConfig',
        configWebviewProvider,
        {
            webviewOptions: {
                retainContextWhenHidden: true
            }
        }
    );

    // 注册树视图
    const statusTreeView = vscode.window.createTreeView('viteCloudStatus', {
        treeDataProvider: statusProvider,
        showCollapseAll: true
    });

    const logsTreeView = vscode.window.createTreeView('viteCloudLogs', {
        treeDataProvider: logsProvider,
        showCollapseAll: true
    });

    // 注册命令
    const openConfigCommand = vscode.commands.registerCommand(
        'viteCloudUploader.openConfig',
        async () => {
            await configWebviewProvider.showConfigPanel();
        }
    );

    const testConnectionCommand = vscode.commands.registerCommand(
        'viteCloudUploader.testConnection',
        async () => {
            vscode.window.showInformationMessage('请使用配置面板中的"测试连接"按钮来测试连接');
        }
    );

    const clearCacheCommand = vscode.commands.registerCommand(
        'viteCloudUploader.clearCache',
        async () => {
            await clearUploadCache();
        }
    );

    const viewLogsCommand = vscode.commands.registerCommand(
        'viteCloudUploader.viewLogs',
        async () => {
            await logsProvider.refresh();
            vscode.commands.executeCommand('viteCloudLogs.focus');
        }
    );

    // 自动检测配置文件
    if (vscode.workspace.getConfiguration('viteCloudUploader').get('autoDetectConfig')) {
        const detector = new ViteConfigDetector();
        detector.detectAndMonitorConfig();
    }

    // 监听配置变化
    const configWatcher = vscode.workspace.onDidChangeConfiguration((e) => {
        if (e.affectsConfiguration('viteCloudUploader')) {
            configWebviewProvider.updateConfiguration();
        }
    });

    // 监听文件保存事件
    const fileSaveWatcher = vscode.workspace.onDidSaveTextDocument((document) => {
        if (document.fileName.includes('vite.config')) {
            configWebviewProvider.refreshConfig();
            statusProvider.refresh();
        }
    });

    // 添加到上下文
    context.subscriptions.push(
        configView,
        statusTreeView,
        logsTreeView,
        openConfigCommand,
        testConnectionCommand,
        clearCacheCommand,
        viewLogsCommand,
        configWatcher,
        fileSaveWatcher
    );

    // 显示激活消息
    vscode.window.showInformationMessage('Vite Cloud Uploader 已激活！');
}

export function deactivate() {
    console.log('Vite Cloud Uploader extension is now deactivated.');
}

async function clearUploadCache(): Promise<void> {
    try {
        const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
        if (!workspaceFolder) {
            vscode.window.showErrorMessage('未找到工作区文件夹');
            return;
        }

        // 清理各种缓存文件
        const cacheFiles = [
            '.oss-cache.json',
            '.cos-cache.json', 
            '.s3-cache.json',
            '.obs-cache.json'
        ];

        const fs = require('fs').promises;
        const path = require('path');

        let clearedCount = 0;
        
        for (const cacheFile of cacheFiles) {
            const filePath = path.join(workspaceFolder.uri.fsPath, cacheFile);
            try {
                await fs.unlink(filePath);
                clearedCount++;
            } catch (error) {
                // 文件不存在时忽略错误
                if ((error as any).code !== 'ENOENT') {
                    console.warn(`清理缓存文件失败: ${cacheFile}`, error);
                }
            }
        }

        if (clearedCount > 0) {
            vscode.window.showInformationMessage(`成功清理了 ${clearedCount} 个缓存文件`);
        } else {
            vscode.window.showInformationMessage('没有找到需要清理的缓存文件');
        }

        // 刷新状态
        statusProvider.refresh();
        logsProvider.refresh();
        
    } catch (error) {
        vscode.window.showErrorMessage(`清理缓存失败: ${error}`);
    }
}