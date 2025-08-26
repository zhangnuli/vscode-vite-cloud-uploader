/**
 * Vite配置文件检测器
 */

import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { CloudConfig, ViteConfigDetection } from '../types';

export class ViteConfigDetector {
    private fileWatcher?: vscode.FileSystemWatcher;

    public detectAndMonitorConfig(): void {
        // 初始检测
        this.detectViteConfig();

        // 监听配置文件变化
        this.startConfigWatcher();
    }

    public async detectViteConfig(): Promise<ViteConfigDetection> {
        const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
        if (!workspaceFolder) {
            return { found: false };
        }

        const configFiles = [
            'vite.config.ts',
            'vite.config.js', 
            'vite.config.mts',
            'vite.config.mjs',
            'vite.config.cjs'
        ];

        for (const configFile of configFiles) {
            const configPath = path.join(workspaceFolder.uri.fsPath, configFile);
            
            if (fs.existsSync(configPath)) {
                const detection = await this.analyzeConfigFile(configPath);
                
                if (detection.hasCloudPlugin) {
                    this.showConfigDetectedMessage(detection);
                }
                
                return detection;
            }
        }

        return { found: false };
    }

    private async analyzeConfigFile(configPath: string): Promise<ViteConfigDetection> {
        try {
            const content = fs.readFileSync(configPath, 'utf8');
            
            // 检测是否包含云存储插件
            const hasCloudPlugin = this.detectCloudPluginUsage(content);
            
            let currentConfig: CloudConfig | undefined;
            const issues: string[] = [];

            if (hasCloudPlugin) {
                // 尝试解析配置
                try {
                    currentConfig = this.parseCloudConfig(content);
                } catch (error) {
                    issues.push(`配置解析失败: ${error}`);
                }

                // 检查配置问题
                if (currentConfig) {
                    this.validateConfig(currentConfig, issues);
                }
            }

            return {
                found: true,
                configPath,
                hasCloudPlugin,
                currentConfig,
                issues: issues.length > 0 ? issues : undefined
            };
        } catch (error) {
            return {
                found: true,
                configPath,
                hasCloudPlugin: false,
                issues: [`读取配置文件失败: ${error}`]
            };
        }
    }

    private detectCloudPluginUsage(content: string): boolean {
        const patterns = [
            /createViteCloudPlugin/,
            /createViteOSSPlugin/,
            /vite-upload-assets-oss/
        ];

        return patterns.some(pattern => pattern.test(content));
    }

    private parseCloudConfig(content: string): CloudConfig | undefined {
        // 这里是简化的配置解析逻辑
        // 实际实现中可能需要使用AST解析器来准确提取配置
        
        try {
            // 提取插件配置对象
            const configMatch = content.match(/createVite(?:Cloud|OSS)Plugin\s*\(\s*({[\s\S]*?})\s*\)/);
            if (!configMatch) {
                return undefined;
            }

            // 简单的JSON解析（实际使用中需要更严格的处理）
            const configStr = configMatch[1];
            
            // 移除注释和处理动态值
            const cleanedConfigStr = this.cleanConfigString(configStr);
            
            // 尝试解析为JSON
            const config = JSON.parse(cleanedConfigStr);
            
            return config as CloudConfig;
        } catch (error) {
            console.error('解析配置失败:', error);
            return undefined;
        }
    }

    private cleanConfigString(configStr: string): string {
        // 移除单行注释
        let cleaned = configStr.replace(/\/\/.*$/gm, '');
        
        // 移除多行注释
        cleaned = cleaned.replace(/\/\*[\s\S]*?\*\//g, '');
        
        // 处理环境变量引用（简化处理）
        cleaned = cleaned.replace(/process\.env\.(\w+)/g, '""');
        
        // 处理其他动态表达式
        cleaned = cleaned.replace(/[a-zA-Z_$][a-zA-Z0-9_$]*\s*\?\s*.*?\s*:\s*.*?(?=[,}])/g, '""');
        
        return cleaned;
    }

    private validateConfig(config: CloudConfig, issues: string[]): void {
        // 验证必需字段
        if (!config.provider) {
            issues.push('缺少provider字段');
        }

        if (!config.publicPath) {
            issues.push('缺少publicPath字段');
        }

        if (!config.include || config.include.length === 0) {
            issues.push('缺少include字段或为空数组');
        }

        // 验证提供商特定配置
        switch (config.provider) {
            case 'oss':
                this.validateOSSConfig(config, issues);
                break;
            case 'cos':
                this.validateCOSConfig(config, issues);
                break;
            case 's3':
                this.validateS3Config(config, issues);
                break;
            case 'obs':
                this.validateOBSConfig(config, issues);
                break;
        }
    }

    private validateOSSConfig(config: CloudConfig, issues: string[]): void {
        if (config.provider !== 'oss') return;
        
        if (!config.oss) {
            issues.push('缺少OSS配置');
            return;
        }

        if (!config.oss.accessKeyId) issues.push('缺少OSS AccessKeyId');
        if (!config.oss.accessKeySecret) issues.push('缺少OSS AccessKeySecret');
        if (!config.oss.bucket) issues.push('缺少OSS存储桶名称');
        if (!config.oss.region) issues.push('缺少OSS地域');
    }

    private validateCOSConfig(config: CloudConfig, issues: string[]): void {
        if (config.provider !== 'cos') return;
        
        if (!config.cos) {
            issues.push('缺少COS配置');
            return;
        }

        if (!config.cos.secretId) issues.push('缺少COS SecretId');
        if (!config.cos.secretKey) issues.push('缺少COS SecretKey');
        if (!config.cos.bucket) issues.push('缺少COS存储桶名称');
        if (!config.cos.region) issues.push('缺少COS地域');
    }

    private validateS3Config(config: CloudConfig, issues: string[]): void {
        if (config.provider !== 's3') return;
        
        if (!config.s3) {
            issues.push('缺少S3配置');
            return;
        }

        if (!config.s3.accessKeyId) issues.push('缺少S3 AccessKeyId');
        if (!config.s3.secretAccessKey) issues.push('缺少S3 SecretAccessKey');
        if (!config.s3.bucket) issues.push('缺少S3存储桶名称');
        if (!config.s3.region) issues.push('缺少S3地域');
    }

    private validateOBSConfig(config: CloudConfig, issues: string[]): void {
        if (config.provider !== 'obs') return;
        
        if (!config.obs) {
            issues.push('缺少OBS配置');
            return;
        }

        if (!config.obs.accessKeyId) issues.push('缺少OBS AccessKeyId');
        if (!config.obs.secretAccessKey) issues.push('缺少OBS SecretAccessKey');
        if (!config.obs.bucket) issues.push('缺少OBS存储桶名称');
        if (!config.obs.endpoint) issues.push('缺少OBS Endpoint');
    }

    private showConfigDetectedMessage(detection: ViteConfigDetection): void {
        const provider = detection.currentConfig?.provider;
        const providerName = provider ? this.getProviderDisplayName(provider) : '云存储';
        
        let message = `检测到 ${providerName} 配置`;
        
        if (detection.issues && detection.issues.length > 0) {
            message += `，但发现 ${detection.issues.length} 个问题`;
            
            vscode.window.showWarningMessage(message, '查看详情', '修复配置').then(action => {
                if (action === '查看详情') {
                    this.showConfigIssues(detection.issues!);
                } else if (action === '修复配置') {
                    vscode.commands.executeCommand('viteCloudUploader.openConfig');
                }
            });
        } else {
            vscode.window.showInformationMessage(message, '查看配置').then(action => {
                if (action === '查看配置') {
                    vscode.commands.executeCommand('viteCloudUploader.openConfig');
                }
            });
        }
    }

    private showConfigIssues(issues: string[]): void {
        const message = '发现以下配置问题:\n\n' + issues.map(issue => `• ${issue}`).join('\n');
        
        vscode.window.showErrorMessage(message, '修复配置').then(action => {
            if (action === '修复配置') {
                vscode.commands.executeCommand('viteCloudUploader.openConfig');
            }
        });
    }

    private getProviderDisplayName(provider: string): string {
        const names: Record<string, string> = {
            'oss': '阿里云OSS',
            'cos': '腾讯云COS',
            's3': 'AWS S3',
            'obs': '华为云OBS'
        };
        return names[provider] || provider;
    }

    private startConfigWatcher(): void {
        const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
        if (!workspaceFolder) return;

        // 监听vite配置文件变化
        this.fileWatcher = vscode.workspace.createFileSystemWatcher(
            new vscode.RelativePattern(workspaceFolder, 'vite.config.*'),
            false, // 不忽略创建事件
            false, // 不忽略修改事件
            false  // 不忽略删除事件
        );

        // 监听文件变化事件
        this.fileWatcher.onDidCreate(() => this.detectViteConfig());
        this.fileWatcher.onDidChange(() => this.detectViteConfig());
        this.fileWatcher.onDidDelete(() => {
            vscode.window.showWarningMessage('Vite配置文件已删除');
        });
    }

    public dispose(): void {
        this.fileWatcher?.dispose();
    }
}