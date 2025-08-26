/**
 * 状态树数据提供程序
 */

import * as vscode from 'vscode';
import { UploadStatus, TreeItem } from '../types';

export class StatusTreeDataProvider implements vscode.TreeDataProvider<TreeItem> {
    private _onDidChangeTreeData: vscode.EventEmitter<TreeItem | undefined | null | void> = new vscode.EventEmitter<TreeItem | undefined | null | void>();
    readonly onDidChangeTreeData: vscode.Event<TreeItem | undefined | null | void> = this._onDidChangeTreeData.event;

    private uploadStatuses: Map<string, UploadStatus> = new Map();

    constructor() {
        // 初始化一些示例状态
        this.initializeStatuses();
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
            // 根据状态设置默认图标
            const status = this.getStatusFromLabel(element.label);
            treeItem.iconPath = this.getStatusIcon(status);
        }

        return treeItem;
    }

    getChildren(element?: TreeItem): Thenable<TreeItem[]> {
        if (!element) {
            // 返回根级别项目
            return Promise.resolve(this.getRootItems());
        } else {
            // 返回子项目
            return Promise.resolve(element.children || []);
        }
    }

    private getRootItems(): TreeItem[] {
        const items: TreeItem[] = [];

        // 总览卡片
        const overview = this.createOverviewItem();
        items.push(overview);

        // 各个提供商的状态
        for (const [provider, status] of this.uploadStatuses) {
            const providerItem = this.createProviderStatusItem(provider, status);
            items.push(providerItem);
        }

        // 如果没有任何状态，显示提示
        if (this.uploadStatuses.size === 0) {
            items.push({
                id: 'no-config',
                label: '暂无配置',
                description: '点击配置云存储',
                tooltip: '请先配置云存储提供商',
                contextValue: 'no-config',
                command: {
                    command: 'viteCloudUploader.openConfig',
                    title: '打开配置',
                    arguments: []
                }
            });
        }

        return items;
    }

    private createOverviewItem(): TreeItem {
        const totalProviders = this.uploadStatuses.size;
        const activeUploads = Array.from(this.uploadStatuses.values())
            .filter(status => status.status === 'uploading').length;
        const successCount = Array.from(this.uploadStatuses.values())
            .filter(status => status.status === 'success').length;
        const errorCount = Array.from(this.uploadStatuses.values())
            .filter(status => status.status === 'error').length;

        let description = `${totalProviders} 个提供商`;
        if (activeUploads > 0) {
            description += ` · ${activeUploads} 个上传中`;
        }
        if (successCount > 0) {
            description += ` · ${successCount} 个成功`;
        }
        if (errorCount > 0) {
            description += ` · ${errorCount} 个错误`;
        }

        return {
            id: 'overview',
            label: '📊 上传概况',
            description,
            tooltip: '云存储上传状态总览',
            contextValue: 'overview',
            children: []
        };
    }

    private createProviderStatusItem(provider: string, status: UploadStatus): TreeItem {
        const providerName = this.getProviderDisplayName(status.provider);
        const statusIcon = this.getStatusText(status.status);
        
        let description = statusIcon;
        
        // 添加进度信息
        if (status.status === 'uploading' && status.progress !== undefined) {
            description += ` ${Math.round(status.progress)}%`;
            if (status.uploadedFiles && status.totalFiles) {
                description += ` (${status.uploadedFiles}/${status.totalFiles})`;
            }
        } else if (status.status === 'success') {
            if (status.uploadedFiles) {
                description += ` ${status.uploadedFiles} 文件`;
            }
            if (status.totalSize) {
                description += ` · ${this.formatFileSize(status.totalSize)}`;
            }
        } else if (status.status === 'error' && status.errors) {
            description += ` ${status.errors.length} 错误`;
        }

        // 创建子项目
        const children = this.createProviderChildren(status);

        return {
            id: `provider-${provider}`,
            label: providerName,
            description,
            tooltip: this.createProviderTooltip(status),
            contextValue: `provider-${status.status}`,
            children: children.length > 0 ? children : undefined
        };
    }

    private createProviderChildren(status: UploadStatus): TreeItem[] {
        const children: TreeItem[] = [];

        // 上传进度详情
        if (status.status === 'uploading') {
            if (status.uploadedFiles && status.totalFiles) {
                children.push({
                    id: `progress-${status.provider}`,
                    label: '📈 上传进度',
                    description: `${status.uploadedFiles}/${status.totalFiles} 文件`,
                    tooltip: `已上传 ${status.uploadedFiles} 个文件，共 ${status.totalFiles} 个文件`,
                    contextValue: 'upload-progress'
                });
            }

            if (status.startTime) {
                const elapsed = Math.round((Date.now() - status.startTime.getTime()) / 1000);
                children.push({
                    id: `elapsed-${status.provider}`,
                    label: '⏱️ 已用时间',
                    description: `${elapsed} 秒`,
                    tooltip: `上传开始时间: ${status.startTime.toLocaleTimeString()}`,
                    contextValue: 'upload-time'
                });
            }
        }

        // 成功详情
        if (status.status === 'success') {
            if (status.endTime && status.startTime) {
                const duration = Math.round((status.endTime.getTime() - status.startTime.getTime()) / 1000);
                children.push({
                    id: `duration-${status.provider}`,
                    label: '⏱️ 上传时长',
                    description: `${duration} 秒`,
                    tooltip: `完成时间: ${status.endTime.toLocaleTimeString()}`,
                    contextValue: 'upload-duration'
                });
            }

            if (status.totalSize) {
                children.push({
                    id: `size-${status.provider}`,
                    label: '📦 传输大小',
                    description: this.formatFileSize(status.totalSize),
                    tooltip: `总共上传了 ${this.formatFileSize(status.totalSize)} 的文件`,
                    contextValue: 'upload-size'
                });
            }
        }

        // 错误详情
        if (status.status === 'error' && status.errors) {
            status.errors.forEach((error, index) => {
                children.push({
                    id: `error-${status.provider}-${index}`,
                    label: '❌ 错误信息',
                    description: error,
                    tooltip: error,
                    contextValue: 'upload-error'
                });
            });
        }

        return children;
    }

    private createProviderTooltip(status: UploadStatus): string {
        const providerName = this.getProviderDisplayName(status.provider);
        const statusText = this.getStatusText(status.status);
        
        let tooltip = `${providerName} - ${statusText}`;
        
        if (status.startTime) {
            tooltip += `\n开始时间: ${status.startTime.toLocaleString()}`;
        }
        
        if (status.endTime) {
            tooltip += `\n完成时间: ${status.endTime.toLocaleString()}`;
        }
        
        return tooltip;
    }

    private getProviderDisplayName(provider: string): string {
        const names: Record<string, string> = {
            'oss': '☁️ 阿里云OSS',
            'cos': '☁️ 腾讯云COS',
            's3': '☁️ AWS S3',
            'obs': '☁️ 华为云OBS'
        };
        return names[provider] || `☁️ ${provider.toUpperCase()}`;
    }

    private getStatusText(status: string): string {
        const statusTexts: Record<string, string> = {
            'idle': '空闲',
            'uploading': '上传中',
            'success': '成功',
            'error': '错误'
        };
        return statusTexts[status] || status;
    }

    private getStatusIcon(status?: string): vscode.ThemeIcon {
        const icons: Record<string, string> = {
            'idle': 'circle-outline',
            'uploading': 'loading~spin',
            'success': 'check',
            'error': 'error',
            'overview': 'dashboard'
        };
        
        const iconName = icons[status || 'idle'] || 'circle-outline';
        return new vscode.ThemeIcon(iconName);
    }

    private getStatusFromLabel(label: string): string {
        if (label.includes('上传中')) return 'uploading';
        if (label.includes('成功')) return 'success';
        if (label.includes('错误')) return 'error';
        if (label.includes('概况')) return 'overview';
        return 'idle';
    }

    private formatFileSize(bytes: number): string {
        if (bytes === 0) return '0 B';
        
        const k = 1024;
        const sizes = ['B', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        
        return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
    }

    private initializeStatuses(): void {
        // 初始化一些示例数据
        // 在实际使用中，这些数据会从实际的上传任务中获取
        
        // this.uploadStatuses.set('oss', {
        //     provider: 'oss',
        //     status: 'success',
        //     uploadedFiles: 15,
        //     totalFiles: 15,
        //     totalSize: 2.5 * 1024 * 1024, // 2.5MB
        //     startTime: new Date(Date.now() - 30000),
        //     endTime: new Date(Date.now() - 5000)
        // });
    }

    // 公共方法用于更新状态
    public updateUploadStatus(provider: string, status: UploadStatus): void {
        this.uploadStatuses.set(provider, status);
        this.refresh();
    }

    public removeUploadStatus(provider: string): void {
        this.uploadStatuses.delete(provider);
        this.refresh();
    }

    public clearAllStatuses(): void {
        this.uploadStatuses.clear();
        this.refresh();
    }
}