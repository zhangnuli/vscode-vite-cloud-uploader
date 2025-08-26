/**
 * Vite配置文件解析器
 * 用于解析vite.config.js/ts文件中的云存储插件配置
 */

import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { CloudConfig, CloudProvider } from '../types';
import { messageManager } from './MessageManager';

export interface ViteConfigInfo {
    configPath: string;
    hasCloudPlugin: boolean;
    pluginConfig: CloudConfig | null;
    pluginName: string | null;
    raw: string;
}

export interface SyncResult {
    success: boolean;
    message: string;
    configPath?: string;
}

export class ViteConfigParser {
    private workspaceRoot: string;
    private configFiles = [
        'vite.config.ts',
        'vite.config.js', 
        'vite.config.mts',
        'vite.config.mjs'
    ];
    
    constructor(workspaceRoot?: string) {
        this.workspaceRoot = workspaceRoot || vscode.workspace.rootPath || '';
    }

    /**
     * 查找项目中的Vite配置文件
     */
    async findViteConfig(): Promise<string | null> {
        if (!this.workspaceRoot) {
            return null;
        }

        for (const configFile of this.configFiles) {
            const configPath = path.join(this.workspaceRoot, configFile);
            if (fs.existsSync(configPath)) {
                return configPath;
            }
        }

        // 查找子目录中的配置文件
        try {
            const entries = fs.readdirSync(this.workspaceRoot, { withFileTypes: true });
            for (const entry of entries) {
                if (entry.isDirectory()) {
                    for (const configFile of this.configFiles) {
                        const subConfigPath = path.join(this.workspaceRoot, entry.name, configFile);
                        if (fs.existsSync(subConfigPath)) {
                            return subConfigPath;
                        }
                    }
                }
            }
        } catch (error) {
            console.warn('搜索Vite配置文件时出错:', error);
        }

        return null;
    }

    /**
     * 解析Vite配置文件
     */
    async parseViteConfig(configPath?: string): Promise<ViteConfigInfo | null> {
        console.log('解析Vite配置文件, 路径:', configPath);
        
        const targetPath = configPath || await this.findViteConfig();
        console.log('目标路径:', targetPath);
        
        if (!targetPath) {
            console.log('未找到Vite配置文件');
            return null;
        }

        try {
            const configContent = fs.readFileSync(targetPath, 'utf-8');
            console.log('配置文件内容长度:', configContent.length);
            
            const result: ViteConfigInfo = {
                configPath: targetPath,
                hasCloudPlugin: false,
                pluginConfig: null,
                pluginName: null,
                raw: configContent
            };

            // 检测云存储插件
            const pluginPatterns = [
                /vite-upload-assets-oss/,
                /createViteCloudPlugin/,
                /uploadOss/,
                /uploadCos/,
                /uploadS3/,
                /uploadObs/,
                /cloudUpload/i
            ];

            let hasPlugin = false;
            let pluginName = null;

            console.log('检测云存储插件...');
            
            for (const pattern of pluginPatterns) {
                console.log('测试模式:', pattern.source);
                if (pattern.test(configContent)) {
                    hasPlugin = true;
                    const match = configContent.match(new RegExp(`(${pattern.source})`, 'i'));
                    if (match) {
                        pluginName = match[1];
                    }
                    console.log('找到插件:', pluginName);
                    break;
                }
            }

            console.log('插件检测结果:', { hasPlugin, pluginName });

            result.hasCloudPlugin = hasPlugin;
            result.pluginName = pluginName;

            if (hasPlugin) {
                console.log('提取插件配置...');
                result.pluginConfig = this.extractPluginConfig(configContent);
                console.log('提取结果:', result.pluginConfig);
            }

            return result;
        } catch (error) {
            console.error('解析Vite配置文件失败:', error);
            return null;
        }
    }

    /**
     * 从配置内容中提取插件配置
     */
    private extractPluginConfig(content: string): CloudConfig | null {
        try {
            console.log('开始提取插件配置...');
            
            // 使用正则表达式提取配置对象
            const configMatches = [
                // createViteCloudPlugin() 配置
                /createViteCloudPlugin\(\s*({[\s\S]*?})\s*\)/,
                // uploadOss() 配置
                /uploadOss\(\s*({[\s\S]*?})\s*\)/,
                // viteUploadOss() 配置
                /viteUploadOss\(\s*({[\s\S]*?})\s*\)/,
                // 通用云存储插件配置
                /cloudUpload\(\s*({[\s\S]*?})\s*\)/i
            ];

            let configStr = null;
            for (const pattern of configMatches) {
                const match = content.match(pattern);
                if (match) {
                    configStr = match[1];
                    console.log('找到配置字符串:', configStr.substring(0, 100) + '...');
                    break;
                }
            }

            if (!configStr) {
                console.log('未找到配置字符串');
                return null;
            }

            // 简单解析配置对象
            const config = this.parseConfigObject(configStr);
            console.log('解析后的配置:', config);
            
            // 转换为标准的CloudConfig格式
            const normalizedConfig = this.normalizeConfig(config);
            console.log('标准化后的配置:', normalizedConfig);
            
            return normalizedConfig;
        } catch (error) {
            console.error('提取插件配置失败:', error);
            return null;
        }
    }

    /**
     * 解析配置对象字符串
     */
    private parseConfigObject(configStr: string): any {
        try {
            // 清理注释和格式化
            let cleanConfig = configStr
                .replace(/\/\/.*$/gm, '') // 移除行注释
                .replace(/\/\*[\s\S]*?\*\//g, '') // 移除块注释
                .replace(/,(\s*[}\]])/g, '$1'); // 移除多余的逗号

            // 使用Function构造器安全解析配置
            const configObj = new Function('return ' + cleanConfig)();
            return configObj;
        } catch (error) {
            console.warn('解析配置对象失败，尝试简单模式:', error);
            return this.parseConfigSimple(configStr);
        }
    }

    /**
     * 简单模式解析配置
     */
    private parseConfigSimple(configStr: string): any {
        const config: any = {};
        
        // 提取常见配置项
        const patterns = {
            provider: /"provider"\s*:\s*['"`]([^'"`]+)['"`]/,
            publicPath: /"publicPath"\s*:\s*['"`]([^'"`]+)['"`]/,
            prefix: /"prefix"\s*:\s*['"`]([^'"`]+)['"`]/,
            maxConcurrency: /"maxConcurrency"\s*:\s*(\d+)/,
            bucket: /"bucket"\s*:\s*['"`]([^'"`]+)['"`]/,
            region: /"region"\s*:\s*['"`]([^'"`]+)['"`]/,
            accessKeyId: /"accessKeyId"\s*:\s*['"`]([^'"`]+)['"`]/,
            accessKeySecret: /"accessKeySecret"\s*:\s*['"`]([^'"`]+)['"`]/,
            secretId: /"secretId"\s*:\s*['"`]([^'"`]+)['"`]/,
            secretKey: /"secretKey"\s*:\s*['"`]([^'"`]+)['"`]/,
            endpoint: /"endpoint"\s*:\s*['"`]([^'"`]+)['"`]/
        };
        
        // 提取include数组
        const includeMatch = configStr.match(/"include"\s*:\s*\[(.*?)\]/s);
        if (includeMatch) {
            const includeStr = includeMatch[1];
            const includeItems = includeStr.match(/['"`]([^'"`]+)['"`]/g);
            if (includeItems) {
                config.include = includeItems.map(item => item.replace(/['"`]/g, ''));
            }
        }
        
        // 提取嵌套的OSS配置
        const ossMatch = configStr.match(/"oss"\s*:\s*{([^}]*)}/);
        if (ossMatch) {
            const ossConfig: any = {};
            const ossContent = ossMatch[1];
            const ossPatterns = {
                bucket: /"bucket"\s*:\s*['"`]([^'"`]+)['"`]/,
                region: /"region"\s*:\s*['"`]([^'"`]+)['"`]/,
                accessKeyId: /"accessKeyId"\s*:\s*['"`]([^'"`]+)['"`]/,
                accessKeySecret: /"accessKeySecret"\s*:\s*['"`]([^'"`]+)['"`]/
            };
            
            for (const [key, pattern] of Object.entries(ossPatterns)) {
                const match = ossContent.match(pattern);
                if (match) {
                    ossConfig[key] = match[1];
                }
            }
            
            if (Object.keys(ossConfig).length > 0) {
                config.oss = ossConfig;
            }
        }

        for (const [key, pattern] of Object.entries(patterns)) {
            const match = configStr.match(pattern);
            if (match) {
                config[key] = match[1];
            }
        }

        return config;
    }

    /**
     * 标准化配置格式
     */
    private normalizeConfig(rawConfig: any): CloudConfig | null {
        if (!rawConfig) {
            return null;
        }

        // 检测云存储类型
        let provider: CloudProvider = rawConfig.provider || 'oss';

        // 如果没有显式指定provider，尝试从配置结构推断
        if (!rawConfig.provider) {
            if (rawConfig.oss) {
                provider = 'oss';
            } else if (rawConfig.cos) {
                provider = 'cos';
            } else if (rawConfig.s3) {
                provider = 's3';
            } else if (rawConfig.obs) {
                provider = 'obs';
            } else if (rawConfig.bucket && rawConfig.region) {
                if (rawConfig.accessKeyId && rawConfig.accessKeySecret) {
                    provider = 'oss';
                } else if (rawConfig.secretId && rawConfig.secretKey) {
                    provider = 'cos';
                } else if (rawConfig.accessKeyId && rawConfig.secretAccessKey) {
                    provider = 's3';
                } else if (rawConfig.access_key_id && rawConfig.secret_access_key) {
                    provider = 'obs';
                }
            }
        }

        // 构建基础配置
        const baseConfig = {
            provider,
            include: rawConfig.include || ['png', 'jpg', 'jpeg', 'gif', 'svg'],
            publicPath: rawConfig.publicPath || ''
        };

        switch (provider) {
            case 'oss':
                const ossConfig = rawConfig.oss || {
                    bucket: rawConfig.bucket || '',
                    region: rawConfig.region || '',
                    accessKeyId: rawConfig.accessKeyId || '',
                    accessKeySecret: rawConfig.accessKeySecret || ''
                };
                return {
                    ...baseConfig,
                    provider: 'oss' as const,
                    oss: ossConfig
                };
            case 'cos':
                return {
                    ...baseConfig,
                    provider: 'cos' as const,
                    cos: {
                        bucket: rawConfig.bucket || '',
                        region: rawConfig.region || '',
                        secretId: rawConfig.secretId || '',
                        secretKey: rawConfig.secretKey || ''
                    }
                };
            case 's3':
                return {
                    ...baseConfig,
                    provider: 's3' as const,
                    s3: {
                        bucket: rawConfig.bucket || '',
                        region: rawConfig.region || '',
                        accessKeyId: rawConfig.accessKeyId || '',
                        secretAccessKey: rawConfig.secretAccessKey || '',
                        endpoint: rawConfig.endpoint || ''
                    }
                };
            case 'obs':
                return {
                    ...baseConfig,
                    provider: 'obs' as const,
                    obs: {
                        bucket: rawConfig.bucket || '',
                        accessKeyId: rawConfig.access_key_id || rawConfig.accessKeyId || '',
                        secretAccessKey: rawConfig.secret_access_key || rawConfig.secretAccessKey || '',
                        endpoint: rawConfig.endpoint || ''
                    }
                };
            default:
                return null;
        }
    }

    /**
     * 同步配置到Vite配置文件
     */
    async syncToViteConfig(config: CloudConfig, configPath?: string): Promise<SyncResult> {
        const targetPath = configPath || await this.findViteConfig();
        if (!targetPath) {
            return {
                success: false,
                message: '未找到Vite配置文件'
            };
        }

        try {
            const currentContent = fs.readFileSync(targetPath, 'utf-8');
            const newContent = this.updateConfigContent(currentContent, config);
            
            // 备份原文件
            const backupPath = targetPath + '.backup';
            fs.writeFileSync(backupPath, currentContent);
            
            // 写入新配置
            fs.writeFileSync(targetPath, newContent);
            
            return {
                success: true,
                message: '配置已同步到Vite配置文件',
                configPath: targetPath
            };
        } catch (error) {
            return {
                success: false,
                message: `同步失败: ${error}`
            };
        }
    }

    /**
     * 更新配置文件内容
     */
    private updateConfigContent(content: string, config: CloudConfig): string {
        // 生成新的插件配置
        const pluginConfig = this.generatePluginConfig(config);
        
        // 查找现有插件配置
        const pluginPatterns = [
            /uploadOss\(\s*{[\s\S]*?}\s*\)/,
            /viteUploadOss\(\s*{[\s\S]*?}\s*\)/
        ];

        let updated = false;
        for (const pattern of pluginPatterns) {
            if (pattern.test(content)) {
                content = content.replace(pattern, pluginConfig);
                updated = true;
                break;
            }
        }

        // 如果没有找到现有配置，添加到plugins数组
        if (!updated) {
            content = this.addPluginToConfig(content, pluginConfig);
        }

        return content;
    }

    /**
     * 生成插件配置代码
     */
    private generatePluginConfig(config: CloudConfig): string {
        const { provider } = config;
        let pluginName = 'uploadOss';
        let configObj: any = {};

        switch (provider) {
            case 'oss':
                const ossConfig = (config as any).oss;
                configObj = {
                    bucket: ossConfig.bucket,
                    region: ossConfig.region,
                    accessKeyId: ossConfig.accessKeyId,
                    accessKeySecret: ossConfig.accessKeySecret
                };
                break;
            case 'cos':
                const cosConfig = (config as any).cos;
                configObj = {
                    bucket: cosConfig.bucket,
                    region: cosConfig.region,
                    secretId: cosConfig.secretId,
                    secretKey: cosConfig.secretKey
                };
                break;
            // 其他provider的处理...
        }

        const configStr = JSON.stringify(configObj, null, 2)
            .replace(/"/g, "'");

        return `${pluginName}(${configStr})`;
    }

    /**
     * 添加插件到配置文件
     */
    private addPluginToConfig(content: string, pluginConfig: string): string {
        // 查找plugins数组
        const pluginsMatch = content.match(/(plugins\s*:\s*\[)([\s\S]*?)(\])/);
        
        if (pluginsMatch) {
            const [full, start, middle, end] = pluginsMatch;
            const newPlugins = middle.trim() 
                ? `${middle.trim()},\n    ${pluginConfig}`
                : `\n    ${pluginConfig}\n  `;
            
            return content.replace(full, `${start}${newPlugins}${end}`);
        } else {
            // 如果没有plugins数组，创建一个
            const defineConfigMatch = content.match(/export\s+default\s+defineConfig\(\s*\{/);
            if (defineConfigMatch) {
                const insertPos = defineConfigMatch.index! + defineConfigMatch[0].length;
                const pluginsArray = `\n  plugins: [\n    ${pluginConfig}\n  ],`;
                return content.slice(0, insertPos) + pluginsArray + content.slice(insertPos);
            }
        }

        return content;
    }

    /**
     * 监听配置文件变化
     */
    createFileWatcher(callback: (configInfo: ViteConfigInfo | null) => void): vscode.FileSystemWatcher | null {
        if (!this.workspaceRoot) {
            return null;
        }

        const pattern = new vscode.RelativePattern(this.workspaceRoot, 'vite.config.{js,ts,mjs,mts}');
        const watcher = vscode.workspace.createFileSystemWatcher(pattern);

        watcher.onDidChange(async (uri) => {
            const configInfo = await this.parseViteConfig(uri.fsPath);
            callback(configInfo);
        });

        watcher.onDidCreate(async (uri) => {
            const configInfo = await this.parseViteConfig(uri.fsPath);
            callback(configInfo);
        });

        watcher.onDidDelete(() => {
            callback(null);
        });

        return watcher;
    }
}