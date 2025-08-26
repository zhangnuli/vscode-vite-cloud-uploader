/**
 * 配置同步服务
 * 处理VSCode扩展与Vite配置文件之间的数据同步
 */

import * as vscode from 'vscode';
import { ViteConfigParser, ViteConfigInfo, SyncResult } from '../utils/ViteConfigParser';
import { CloudConfig } from '../types';
import { messageManager } from '../utils/MessageManager';

export interface ConfigStatus {
    hasViteConfig: boolean;
    hasCloudPlugin: boolean;
    configPath?: string;
    pluginName?: string;
    lastSync?: Date;
    syncStatus: 'synced' | 'out-of-sync' | 'error' | 'unknown';
}

export class ConfigSyncService {
    private parser: ViteConfigParser;
    private configWatcher?: vscode.FileSystemWatcher;
    private currentConfigInfo: ViteConfigInfo | null = null;
    private eventEmitter = new vscode.EventEmitter<ConfigStatus>();
    
    constructor(workspaceRoot?: string) {
        this.parser = new ViteConfigParser(workspaceRoot);
        this.initializeWatcher();
    }

    public readonly onConfigChanged = this.eventEmitter.event;

    /**
     * 初始化配置监听器
     */
    private initializeWatcher() {
        const watcher = this.parser.createFileWatcher((configInfo) => {
            this.currentConfigInfo = configInfo;
            this.notifyConfigChanged();
        });
        if (watcher) {
            this.configWatcher = watcher;
        }
    }

    /**
     * 获取当前配置状态
     */
    async getConfigStatus(): Promise<ConfigStatus> {
        console.log('获取配置状态...');
        
        if (!this.currentConfigInfo) {
            console.log('解析Vite配置...');
            this.currentConfigInfo = await this.parser.parseViteConfig();
        }

        console.log('当前配置信息:', this.currentConfigInfo);

        const status: ConfigStatus = {
            hasViteConfig: !!this.currentConfigInfo,
            hasCloudPlugin: this.currentConfigInfo?.hasCloudPlugin || false,
            configPath: this.currentConfigInfo?.configPath,
            pluginName: this.currentConfigInfo?.pluginName || undefined,
            syncStatus: 'unknown'
        };

        console.log('配置状态:', status);

        // 检查同步状态
        if (status.hasCloudPlugin && this.currentConfigInfo?.pluginConfig) {
            console.log('检查同步状态...');
            status.syncStatus = await this.checkSyncStatus(this.currentConfigInfo.pluginConfig);
        }

        console.log('最终状态:', status);
        return status;
    }

    /**
     * 检查同步状态
     */
    private async checkSyncStatus(viteConfig: CloudConfig): Promise<'synced' | 'out-of-sync' | 'error'> {
        try {
            // 获取扩展中保存的配置
            const extensionConfig = this.getExtensionConfig();
            
            if (!extensionConfig) {
                return 'out-of-sync';
            }

            // 比较配置
            const isSynced = this.compareConfigs(viteConfig, extensionConfig);
            return isSynced ? 'synced' : 'out-of-sync';
        } catch (error) {
            console.error('检查同步状态失败:', error);
            return 'error';
        }
    }

    /**
     * 获取扩展中的配置
     */
    private getExtensionConfig(): CloudConfig | null {
        const config = vscode.workspace.getConfiguration('viteCloudUploader');
        const savedConfig = config.get<CloudConfig>('lastSavedConfig');
        return savedConfig || null;
    }

    /**
     * 比较两个配置是否相同
     */
    private compareConfigs(config1: CloudConfig, config2: CloudConfig): boolean {
        if (config1.provider !== config2.provider) {
            return false;
        }

        const provider = config1.provider;
        const c1Data = (config1 as any)[provider];
        const c2Data = (config2 as any)[provider];

        if (!c1Data || !c2Data) {
            return false;
        }

        // 比较主要字段
        const fields = this.getProviderFields(provider);
        for (const field of fields) {
            if (c1Data[field] !== c2Data[field]) {
                return false;
            }
        }

        return true;
    }

    /**
     * 获取提供商的主要字段
     */
    private getProviderFields(provider: string): string[] {
        const fieldMap: Record<string, string[]> = {
            oss: ['bucket', 'region', 'accessKeyId', 'accessKeySecret'],
            cos: ['bucket', 'region', 'secretId', 'secretKey'],
            s3: ['bucket', 'region', 'accessKeyId', 'secretAccessKey', 'endpoint'],
            obs: ['bucket', 'accessKeyId', 'secretAccessKey', 'endpoint']
        };
        
        return fieldMap[provider] || [];
    }

    /**
     * 从Vite配置导入到扩展
     */
    async importFromViteConfig(): Promise<SyncResult> {
        try {
            // 重新解析配置以确保是最新的
            this.currentConfigInfo = await this.parser.parseViteConfig();
            
            if (!this.currentConfigInfo?.pluginConfig) {
                return {
                    success: false,
                    message: '未找到Vite配置文件中的云存储插件配置'
                };
            }

            console.log('准备导入配置:', this.currentConfigInfo.pluginConfig);

            // 保存到扩展配置
            const config = vscode.workspace.getConfiguration('viteCloudUploader');
            await config.update('lastSavedConfig', this.currentConfigInfo.pluginConfig, vscode.ConfigurationTarget.Workspace);
            
            console.log('配置已保存到扩展设置');

            // 通知WebView更新
            await messageManager.postToWebView({
                command: 'config-update',
                data: {
                    config: this.currentConfigInfo.pluginConfig,
                    source: 'vite-config',
                    configPath: this.currentConfigInfo.configPath
                }
            });

            this.notifyConfigChanged();

            return {
                success: true,
                message: '已从Vite配置文件导入配置',
                configPath: this.currentConfigInfo.configPath
            };
        } catch (error) {
            console.error('导入配置失败:', error);
            return {
                success: false,
                message: `导入失败: ${error}`
            };
        }
    }

    /**
     * 从扩展导出到Vite配置
     */
    async exportToViteConfig(config: CloudConfig): Promise<SyncResult> {
        try {
            const result = await this.parser.syncToViteConfig(config);
            
            if (result.success) {
                // 更新当前配置信息
                this.currentConfigInfo = await this.parser.parseViteConfig();
                
                // 保存到扩展配置
                const extensionConfig = vscode.workspace.getConfiguration('viteCloudUploader');
                await extensionConfig.update('lastSavedConfig', config, vscode.ConfigurationTarget.Workspace);
                
                this.notifyConfigChanged();
            }

            return result;
        } catch (error) {
            return {
                success: false,
                message: `导出失败: ${error}`
            };
        }
    }

    /**
     * 双向同步配置
     */
    async syncConfigs(direction: 'import' | 'export' | 'auto', config?: CloudConfig): Promise<SyncResult> {
        const status = await this.getConfigStatus();

        if (direction === 'auto') {
            // 自动判断同步方向
            if (status.hasCloudPlugin && status.syncStatus === 'out-of-sync') {
                // 询问用户选择同步方向
                const choice = await vscode.window.showQuickPick(
                    [
                        { label: '从Vite配置导入', value: 'import' },
                        { label: '导出到Vite配置', value: 'export' }
                    ],
                    { placeHolder: '检测到配置不同步，请选择同步方向' }
                );

                if (choice?.value === 'import') {
                    return await this.importFromViteConfig();
                } else if (choice?.value === 'export' && config) {
                    return await this.exportToViteConfig(config);
                } else {
                    return { success: false, message: '用户取消同步' };
                }
            } else if (!status.hasCloudPlugin && config) {
                // Vite配置中没有插件，导出当前配置
                return await this.exportToViteConfig(config);
            } else if (status.hasCloudPlugin && !config) {
                // 扩展中没有配置，从Vite导入
                return await this.importFromViteConfig();
            }
        } else if (direction === 'import') {
            return await this.importFromViteConfig();
        } else if (direction === 'export' && config) {
            return await this.exportToViteConfig(config);
        }

        return { success: false, message: '无需同步或参数不足' };
    }

    /**
     * 获取Vite配置信息
     */
    async getViteConfigInfo(): Promise<ViteConfigInfo | null> {
        if (!this.currentConfigInfo) {
            this.currentConfigInfo = await this.parser.parseViteConfig();
        }
        return this.currentConfigInfo;
    }

    /**
     * 通知配置变化
     */
    private notifyConfigChanged() {
        this.getConfigStatus().then(status => {
            this.eventEmitter.fire(status);
        });
    }

    /**
     * 检查工作空间是否有Vite项目
     */
    async hasViteProject(): Promise<boolean> {
        const configPath = await this.parser.findViteConfig();
        return !!configPath;
    }

    /**
     * 释放资源
     */
    dispose() {
        if (this.configWatcher) {
            this.configWatcher.dispose();
        }
        this.eventEmitter.dispose();
    }
}