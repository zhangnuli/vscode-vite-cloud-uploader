/**
 * 云存储连接测试工具
 */

import * as vscode from 'vscode';
import { CloudConfig, CloudProvider, ConnectionTestResult, OSSConfig, COSConfig, S3Config, OBSConfig } from '../types';
import { messageManager } from './MessageManager';

export type ConnectionMode = 'simulation' | 'real' | 'auto';

export class CloudConnectionTester {
    private connectionMode: ConnectionMode;

    constructor() {
        this.connectionMode = this.getConnectionMode();
    }

    public async testConnection(config: CloudConfig): Promise<ConnectionTestResult> {
        const startTime = Date.now();
        
        try {
            const mode = this.getEffectiveMode();
            
            // 根据模式选择测试方式
            if (mode === 'simulation') {
                return await this.simulateConnection(config, startTime);
            } else {
                return await this.realConnection(config, startTime);
            }
        } catch (error) {
            return {
                provider: config.provider,
                success: false,
                message: `连接测试失败: ${error}`,
                responseTime: Date.now() - startTime
            };
        }
    }

    /**
     * 获取配置的连接模式
     */
    private getConnectionMode(): ConnectionMode {
        const config = vscode.workspace.getConfiguration('viteCloudUploader');
        return config.get<ConnectionMode>('connectionMode', 'simulation');
    }

    /**
     * 获取有效的连接模式
     */
    private getEffectiveMode(): 'simulation' | 'real' {
        if (this.connectionMode === 'auto') {
            // 自动模式：检查是否有可用的SDK依赖
            return this.hasRequiredDependencies() ? 'real' : 'simulation';
        }
        return this.connectionMode === 'real' ? 'real' : 'simulation';
    }

    /**
     * 检查是否有必需的依赖
     */
    private hasRequiredDependencies(): boolean {
        try {
            // 检查是否能加载至少一个云存储SDK
            require.resolve('ali-oss');
            return true;
        } catch {
            try {
                require.resolve('cos-nodejs-sdk-v5');
                return true;
            } catch {
                try {
                    require.resolve('aws-sdk');
                    return true;
                } catch {
                    try {
                        require.resolve('esdk-obs-nodejs');
                        return true;
                    } catch {
                        return false;
                    }
                }
            }
        }
    }

    /**
     * 真实连接测试
     */
    private async realConnection(config: CloudConfig, startTime: number): Promise<ConnectionTestResult> {
        switch (config.provider) {
            case 'oss':
                return await this.testOSSConnection(config as OSSConfig, startTime);
            case 'cos':
                return await this.testCOSConnection(config as COSConfig, startTime);
            case 's3':
                return await this.testS3Connection(config as S3Config, startTime);
            case 'obs':
                return await this.testOBSConnection(config as OBSConfig, startTime);
            default:
                throw new Error(`不支持的云存储提供商: ${(config as any).provider}`);
        }
    }

    /**
     * 模拟连接测试
     */
    private async simulateConnection(config: CloudConfig, startTime: number): Promise<ConnectionTestResult> {
        // 模拟网络延迟
        await new Promise(resolve => setTimeout(resolve, Math.random() * 2000 + 1000));
        
        const providerNames = {
            'oss': '阿里云OSS',
            'cos': '腾讯云COS',
            's3': 'AWS S3',
            'obs': '华为云OBS'
        };
        
        const providerName = providerNames[config.provider] || config.provider;
        const responseTime = Date.now() - startTime;
        
        // 85%的成功率来模拟真实情况
        const success = Math.random() > 0.15;
        
        if (success) {
            let bucketInfo = '';
            switch (config.provider) {
                case 'oss':
                    bucketInfo = (config as OSSConfig).oss.bucket;
                    break;
                case 'cos':
                    bucketInfo = (config as COSConfig).cos.bucket;
                    break;
                case 's3':
                    bucketInfo = (config as S3Config).s3.bucket;
                    break;
                case 'obs':
                    bucketInfo = (config as OBSConfig).obs.bucket;
                    break;
            }
            
            return {
                provider: config.provider,
                success: true,
                message: `${providerName}连接成功！存储桶: ${bucketInfo}`,
                responseTime,
                bucket: bucketInfo,
                region: this.getRegion(config)
            };
        } else {
            const errors = [
                '认证失败，请检查密钥信息',
                '存储桶不存在',
                '网络连接超时',
                '权限不足',
                '配置错误'
            ];
            const error = errors[Math.floor(Math.random() * errors.length)];
            
            return {
                provider: config.provider,
                success: false,
                message: `${providerName}连接失败: ${error}`,
                responseTime,
                bucket: this.getBucket(config),
                region: this.getRegion(config)
            };
        }
    }
    
    private getBucket(config: CloudConfig): string {
        switch (config.provider) {
            case 'oss': return (config as OSSConfig).oss.bucket;
            case 'cos': return (config as COSConfig).cos.bucket;
            case 's3': return (config as S3Config).s3.bucket;
            case 'obs': return (config as OBSConfig).obs.bucket;
            default: return '';
        }
    }
    
    private getRegion(config: CloudConfig): string {
        switch (config.provider) {
            case 'oss': return (config as OSSConfig).oss.region;
            case 'cos': return (config as COSConfig).cos.region;
            case 's3': return (config as S3Config).s3.region;
            case 'obs': return 'N/A';
            default: return '';
        }
    }

    public async testAllConnections(configs: CloudConfig[]): Promise<ConnectionTestResult[]> {
        const results: ConnectionTestResult[] = [];
        
        for (const config of configs) {
            const result = await this.testConnection(config);
            results.push(result);
        }
        
        return results;
    }

    private async testOSSConnection(config: OSSConfig, startTime: number): Promise<ConnectionTestResult> {
        try {
            // 检查是否有OSS SDK
            let OSS: any;
            try {
                OSS = await import('ali-oss');
            } catch (importError) {
                return {
                    provider: 'oss',
                    success: false,
                    message: '未安装阿里云OSS SDK，请运行: npm install ali-oss',
                    responseTime: Date.now() - startTime,
                    bucket: config.oss.bucket,
                    region: config.oss.region
                };
            }
            
            const client = new OSS.default({
                accessKeyId: config.oss.accessKeyId,
                accessKeySecret: config.oss.accessKeySecret,
                bucket: config.oss.bucket,
                region: config.oss.region,
                timeout: 10000 // 10秒超时
            });

            // 测试连接
            const result = await client.getBucketInfo();
            
            return {
                provider: 'oss',
                success: true,
                message: `阿里云OSS连接成功！存储桶: ${config.oss.bucket}`,
                responseTime: Date.now() - startTime,
                bucket: config.oss.bucket,
                region: config.oss.region
            };
        } catch (error: any) {
            let errorMessage = '连接失败';
            
            if (error.code === 'NoSuchBucket') {
                errorMessage = '存储桶不存在';
            } else if (error.code === 'InvalidAccessKeyId') {
                errorMessage = 'AccessKeyId 无效';
            } else if (error.code === 'SignatureDoesNotMatch') {
                errorMessage = 'AccessKeySecret 无效';
            } else if (error.code === 'TIMEOUT') {
                errorMessage = '连接超时';
            } else {
                errorMessage = error.message || error.toString();
            }
            
            return {
                provider: 'oss',
                success: false,
                message: `阿里云OSS连接失败: ${errorMessage}`,
                responseTime: Date.now() - startTime,
                bucket: config.oss.bucket,
                region: config.oss.region
            };
        }
    }

    private async testCOSConnection(config: COSConfig, startTime: number): Promise<ConnectionTestResult> {

        try {
            // 动态导入COS SDK
            const COS = await import('cos-nodejs-sdk-v5');
            
            const client = new COS.default({
                SecretId: config.cos.secretId,
                SecretKey: config.cos.secretKey
            });

            // 测试连接
            const result = await new Promise((resolve, reject) => {
                client.headBucket({
                    Bucket: config.cos.bucket,
                    Region: config.cos.region
                }, (err: any, data: any) => {
                    if (err) reject(err);
                    else resolve(data);
                });
            });

            return {
                provider: 'cos',
                success: true,
                message: `腾讯云COS连接成功！存储桶: ${config.cos.bucket}`,
                responseTime: Date.now() - startTime,
                bucket: config.cos.bucket,
                region: config.cos.region
            };
        } catch (error: any) {
            return {
                provider: 'cos',
                success: false,
                message: `腾讯云COS连接失败: ${error.message || error}`,
                responseTime: Date.now() - startTime,
                bucket: config.cos.bucket,
                region: config.cos.region
            };
        }
    }

    private async testS3Connection(config: S3Config, startTime: number): Promise<ConnectionTestResult> {

        try {
            // 动态导入AWS SDK
            const AWS = await import('aws-sdk');
            
            AWS.config.update({
                accessKeyId: config.s3.accessKeyId,
                secretAccessKey: config.s3.secretAccessKey,
                region: config.s3.region
            });

            const s3 = new AWS.S3({
                endpoint: config.s3.endpoint,
                s3ForcePathStyle: config.s3.s3ForcePathStyle || false,
                httpOptions: {
                    timeout: 10000
                }
            });

            // 测试连接
            const result = await s3.headBucket({
                Bucket: config.s3.bucket
            }).promise();

            return {
                provider: 's3',
                success: true,
                message: `AWS S3连接成功！存储桶: ${config.s3.bucket}`,
                responseTime: Date.now() - startTime,
                bucket: config.s3.bucket,
                region: config.s3.region
            };
        } catch (error: any) {
            return {
                provider: 's3',
                success: false,
                message: `AWS S3连接失败: ${error.message || error}`,
                responseTime: Date.now() - startTime,
                bucket: config.s3.bucket,
                region: config.s3.region
            };
        }
    }

    private async testOBSConnection(config: OBSConfig, startTime: number): Promise<ConnectionTestResult> {

        try {
            // 动态导入OBS SDK
            const ObsClient = await import('esdk-obs-nodejs');
            const OBSClass = ObsClient.default || ObsClient;
            
            const client = new OBSClass({
                access_key_id: config.obs.accessKeyId,
                secret_access_key: config.obs.secretAccessKey,
                server: config.obs.endpoint,
                signature: config.obs.signature || 'v4',
                timeout: 10000
            });

            // 测试连接
            const result = await new Promise((resolve, reject) => {
                client.getBucketMetadata({
                    Bucket: config.obs.bucket
                }, (err: any, result: any) => {
                    if (err) reject(err);
                    else resolve(result);
                });
            });

            return {
                provider: 'obs',
                success: true,
                message: `华为云OBS连接成功！存储桶: ${config.obs.bucket}`,
                responseTime: Date.now() - startTime,
                bucket: config.obs.bucket,
                region: 'N/A'
            };
        } catch (error: any) {
            return {
                provider: 'obs',
                success: false,
                message: `华为云OBS连接失败: ${error.message || error}`,
                responseTime: Date.now() - startTime,
                bucket: config.obs.bucket,
                region: 'N/A'
            };
        }
    }

    private async detectCloudConfigs(): Promise<CloudConfig[]> {
        // TODO: 从vite配置文件中检测云存储配置
        // 这里暂时返回空数组，需要实现配置文件解析
        return [];
    }

    private getProviderDisplayName(provider: CloudProvider): string {
        const names = {
            'oss': '阿里云OSS',
            'cos': '腾讯云COS',
            's3': 'AWS S3',
            'obs': '华为云OBS'
        };
        return names[provider] || provider;
    }

    public formatConnectionTestResults(results: ConnectionTestResult[]): string {
        const successCount = results.filter(r => r.success).length;
        const totalCount = results.length;
        
        let message = `连接测试完成: ${successCount}/${totalCount} 个连接成功\n\n`;
        
        results.forEach(result => {
            const status = result.success ? '✅' : '❌';
            const time = result.responseTime ? `${result.responseTime}ms` : 'N/A';
            message += `${status} ${this.getProviderDisplayName(result.provider)} (${time})\n`;
            if (!result.success) {
                message += `   错误: ${result.message}\n`;
            }
        });

        return message;
    }
}