/**
 * 日志树数据提供程序
 */

import * as vscode from 'vscode';
import { LogEntry, TreeItem } from '../types';

export class LogsTreeDataProvider implements vscode.TreeDataProvider<TreeItem> {
    private _onDidChangeTreeData: vscode.EventEmitter<TreeItem | undefined | null | void> = new vscode.EventEmitter<TreeItem | undefined | null | void>();
    readonly onDidChangeTreeData: vscode.Event<TreeItem | undefined | null | void> = this._onDidChangeTreeData.event;

    private logs: LogEntry[] = [];
    private maxLogs = 100; // 最大保存日志数量

    constructor() {
        // 添加一些示例日志
        this.initializeSampleLogs();
    }

    refresh(): void {
        this._onDidChangeTreeData.fire();
    }

    getTreeItem(element: TreeItem): vscode.TreeItem {
        const treeItem = new vscode.TreeItem(element.label, vscode.TreeItemCollapsibleState.None);
        
        treeItem.description = element.description;
        treeItem.tooltip = element.tooltip;
        treeItem.contextValue = element.contextValue;
        treeItem.command = element.command;

        // 设置图标
        if (element.iconPath) {
            treeItem.iconPath = element.iconPath;
        } else {
            // 根据日志级别设置图标
            const level = this.getLevelFromContextValue(element.contextValue);
            treeItem.iconPath = this.getLevelIcon(level);
        }

        return treeItem;
    }

    getChildren(element?: TreeItem): Thenable<TreeItem[]> {
        if (!element) {
            // 返回根级别项目
            return Promise.resolve(this.getRootItems());
        }
        
        return Promise.resolve([]);
    }

    private getRootItems(): TreeItem[] {
        if (this.logs.length === 0) {
            return [{
                id: 'no-logs',
                label: '暂无日志',
                description: '尚未进行任何上传操作',
                tooltip: '当进行上传操作时，日志会在这里显示',
                contextValue: 'no-logs'
            }];
        }

        // 按时间倒序排列（最新的在前面）
        const sortedLogs = [...this.logs].sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
        
        return sortedLogs.map((log, index) => this.createLogItem(log, index));
    }

    private createLogItem(log: LogEntry, index: number): TreeItem {
        const timeStr = log.timestamp.toLocaleTimeString();
        const providerName = this.getProviderDisplayName(log.provider);
        const levelIcon = this.getLevelIcon(log.level);
        
        // 构建标签
        let label = `${timeStr} - ${providerName}`;
        
        // 构建描述
        let description = log.message;
        
        // 如果消息太长，截断并添加省略号
        if (description.length > 50) {
            description = description.substring(0, 47) + '...';
        }

        // 构建详细的提示信息
        let tooltip = `时间: ${log.timestamp.toLocaleString()}\n`;
        tooltip += `提供商: ${providerName}\n`;
        tooltip += `级别: ${log.level.toUpperCase()}\n`;
        tooltip += `消息: ${log.message}`;
        
        if (log.details) {
            tooltip += `\n详情: ${JSON.stringify(log.details, null, 2)}`;
        }

        return {
            id: `log-${index}`,
            label,
            description,
            tooltip,
            contextValue: `log-${log.level}`,
            command: {
                command: 'viteCloudUploader.showLogDetails',
                title: '查看日志详情',
                arguments: [log]
            }
        };
    }

    private getProviderDisplayName(provider: string): string {
        const names: Record<string, string> = {
            'oss': 'OSS',
            'cos': 'COS',
            's3': 'S3',
            'obs': 'OBS'
        };
        return names[provider] || provider.toUpperCase();
    }

    private getLevelIcon(level: string): vscode.ThemeIcon {
        const icons: Record<string, string> = {
            'info': 'info',
            'warn': 'warning',
            'error': 'error',
            'success': 'check'
        };
        
        const iconName = icons[level] || 'circle-outline';
        return new vscode.ThemeIcon(iconName);
    }

    private getLevelFromContextValue(contextValue?: string): string {
        if (!contextValue) return 'info';
        
        const parts = contextValue.split('-');
        return parts.length > 1 ? parts[1] : 'info';
    }

    private initializeSampleLogs(): void {
        // 添加一些示例日志
        this.addLog({
            timestamp: new Date(Date.now() - 60000), // 1分钟前
            level: 'info',
            provider: 'oss',
            message: '开始上传资源文件...'
        });

        this.addLog({
            timestamp: new Date(Date.now() - 45000), // 45秒前
            level: 'success',
            provider: 'oss',
            message: '成功上传 logo.png (12.3 KB)'
        });

        this.addLog({
            timestamp: new Date(Date.now() - 30000), // 30秒前
            level: 'warn',
            provider: 'oss',
            message: '文件 banner.jpg 已存在，跳过上传'
        });

        this.addLog({
            timestamp: new Date(Date.now() - 15000), // 15秒前
            level: 'success',
            provider: 'oss',
            message: '上传完成！共处理 8 个文件 (2.5 MB)'
        });
    }

    // 公共方法用于添加日志
    public addLog(log: LogEntry): void {
        this.logs.push(log);
        
        // 保持日志数量不超过最大值
        if (this.logs.length > this.maxLogs) {
            this.logs = this.logs.slice(-this.maxLogs);
        }
        
        this.refresh();
    }

    public addInfo(provider: string, message: string, details?: any): void {
        this.addLog({
            timestamp: new Date(),
            level: 'info',
            provider: provider as any,
            message,
            details
        });
    }

    public addWarning(provider: string, message: string, details?: any): void {
        this.addLog({
            timestamp: new Date(),
            level: 'warn',
            provider: provider as any,
            message,
            details
        });
    }

    public addError(provider: string, message: string, details?: any): void {
        this.addLog({
            timestamp: new Date(),
            level: 'error',
            provider: provider as any,
            message,
            details
        });
    }

    public addSuccess(provider: string, message: string, details?: any): void {
        this.addLog({
            timestamp: new Date(),
            level: 'success',
            provider: provider as any,
            message,
            details
        });
    }

    public clearLogs(): void {
        this.logs = [];
        this.refresh();
    }

    public exportLogs(): string {
        const logsJson = JSON.stringify(this.logs, null, 2);
        return logsJson;
    }

    public getLogsCount(): number {
        return this.logs.length;
    }

    public getLogsByLevel(level: string): LogEntry[] {
        return this.logs.filter(log => log.level === level);
    }

    public getLogsByProvider(provider: string): LogEntry[] {
        return this.logs.filter(log => log.provider === provider);
    }

    public getRecentLogs(minutes: number = 10): LogEntry[] {
        const cutoffTime = new Date(Date.now() - minutes * 60 * 1000);
        return this.logs.filter(log => log.timestamp > cutoffTime);
    }
}