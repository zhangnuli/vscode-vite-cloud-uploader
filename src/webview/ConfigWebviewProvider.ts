/**
 * 配置面板Webview提供程序
 */

import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { CloudConfig, CloudProvider } from '../types';
import { CloudConnectionTester } from '../utils/CloudConnectionTester';
import { messageManager } from '../utils/MessageManager';
import { ConfigSyncService, ConfigStatus } from '../services/ConfigSyncService';

export class ConfigWebviewProvider implements vscode.WebviewViewProvider {
    private _view?: vscode.WebviewView;
    private _context: vscode.ExtensionContext;
    private configSyncService: ConfigSyncService;

    constructor(context: vscode.ExtensionContext) {
        this._context = context;
        this.configSyncService = new ConfigSyncService(vscode.workspace.rootPath || undefined);
        this.setupMessageHandlers();
        this.setupConfigSync();
    }

    private setupMessageHandlers(): void {
        // 注册消息处理器
        messageManager.registerMessageHandler('testConnection', (data) => this.testConnection(data.config));
        messageManager.registerMessageHandler('saveConfig', (data) => this.saveConfig(data.config));
        messageManager.registerMessageHandler('loadCurrentConfig', () => this.loadCurrentConfig());
        messageManager.registerMessageHandler('importFromVite', () => this.importFromViteConfig());
        messageManager.registerMessageHandler('exportToVite', (data) => this.exportToViteConfig(data.config));
        messageManager.registerMessageHandler('checkConfigStatus', () => this.checkConfigStatus());
        messageManager.registerMessageHandler('syncConfigs', (data) => this.syncConfigs(data.direction, data.config));
    }

    private setupConfigSync(): void {
        // 监听配置变化
        this.configSyncService.onConfigChanged((status: ConfigStatus) => {
            this.notifyConfigStatusChanged(status);
        });
    }

    public resolveWebviewView(
        webviewView: vscode.WebviewView,
        context: vscode.WebviewViewResolveContext,
        _token: vscode.CancellationToken,
    ): void {
        this._view = webviewView;

        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [
                vscode.Uri.joinPath(this._context.extensionUri, 'media'),
                vscode.Uri.joinPath(this._context.extensionUri, 'out', 'webview')
            ]
        };

        // 设置MessageManager的WebView实例
        messageManager.setWebView(webviewView.webview);

        webviewView.webview.html = this.getHtmlForWebview(webviewView.webview);

        // 处理来自webview的消息
        webviewView.webview.onDidReceiveMessage(async (data) => {
            await this.handleWebviewMessage(data);
        });

        // 加载当前配置
        this.loadCurrentConfig();
    }

    private getHtmlForWebview(webview: vscode.Webview): string {
        // 获取资源URI
        const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(
            this._context.extensionUri, 'media', 'config-panel.js'
        ));
        const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(
            this._context.extensionUri, 'media', 'config-panel.css'
        ));

        return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Vite Cloud Uploader 配置</title>
    <link href="${styleUri}" rel="stylesheet">
    <style>
        body {
            font-family: var(--vscode-font-family);
            color: var(--vscode-foreground);
            background: var(--vscode-editor-background);
            margin: 0;
            padding: 16px;
        }
        
        .config-form {
            max-width: 100%;
        }
        
        .form-group {
            margin-bottom: 16px;
        }
        
        .form-label {
            display: block;
            margin-bottom: 4px;
            font-weight: 600;
            color: var(--vscode-input-foreground);
        }
        
        .form-input {
            width: 100%;
            padding: 8px;
            background: var(--vscode-input-background);
            color: var(--vscode-input-foreground);
            border: 1px solid var(--vscode-input-border);
            border-radius: 2px;
            box-sizing: border-box;
        }
        
        .form-select {
            width: 100%;
            padding: 8px;
            background: var(--vscode-dropdown-background);
            color: var(--vscode-dropdown-foreground);
            border: 1px solid var(--vscode-dropdown-border);
            border-radius: 2px;
        }
        
        .btn {
            padding: 8px 16px;
            margin: 4px;
            background: var(--vscode-button-background);
            color: var(--vscode-button-foreground);
            border: none;
            border-radius: 2px;
            cursor: pointer;
        }
        
        .btn:hover {
            background: var(--vscode-button-hoverBackground);
        }
        
        .btn-secondary {
            background: var(--vscode-button-secondaryBackground);
            color: var(--vscode-button-secondaryForeground);
        }
        
        .btn-secondary:hover {
            background: var(--vscode-button-secondaryHoverBackground);
        }
        
        .provider-section {
            border: 1px solid var(--vscode-panel-border);
            border-radius: 4px;
            padding: 16px;
            margin-bottom: 16px;
        }
        
        .provider-title {
            font-size: 18px;
            font-weight: bold;
            margin-bottom: 12px;
            color: var(--vscode-editor-foreground);
        }
        
        .hidden {
            display: none;
        }
        
        .status-indicator {
            display: inline-block;
            width: 12px;
            height: 12px;
            border-radius: 50%;
            margin-right: 8px;
        }
        
        .status-success {
            background-color: #4CAF50;
        }
        
        .status-error {
            background-color: #F44336;
        }
        
        .status-testing {
            background-color: #FF9800;
            animation: pulse 1s infinite;
        }
        
        @keyframes pulse {
            0% { opacity: 1; }
            50% { opacity: 0.5; }
            100% { opacity: 1; }
        }

        /* Vite配置同步样式 */
        .sync-status {
            display: flex;
            align-items: center;
            gap: 8px;
            margin-bottom: 12px;
            padding: 8px 12px;
            background: var(--vscode-editor-inactiveSelectionBackground);
            border-radius: 4px;
            border-left: 3px solid var(--vscode-progressBar-background);
        }

        .status-icon {
            font-size: 16px;
            width: 20px;
            text-align: center;
        }

        .status-text {
            flex: 1;
            font-size: 13px;
            color: var(--vscode-input-foreground);
        }

        .sync-buttons {
            display: flex;
            gap: 8px;
            margin-bottom: 12px;
            flex-wrap: wrap;
        }

        .sync-buttons .btn {
            flex: 1;
            min-width: auto;
            font-size: 12px;
            padding: 6px 12px;
        }

        .config-info {
            background: var(--vscode-editor-background);
            border: 1px solid var(--vscode-widget-border);
            border-radius: 4px;
            padding: 12px;
            font-size: 12px;
        }

        .info-item {
            display: flex;
            justify-content: space-between;
            margin-bottom: 6px;
        }

        .info-item:last-child {
            margin-bottom: 0;
        }

        .info-item label {
            color: var(--vscode-descriptionForeground);
            font-weight: 500;
        }

        .sync-indicator {
            padding: 2px 8px;
            border-radius: 10px;
            font-size: 11px;
            font-weight: 600;
        }

        .sync-indicator.synced {
            background: #107c10;
            color: white;
        }

        .sync-indicator.out-of-sync {
            background: #ffb900;
            color: black;
        }

        .sync-indicator.error {
            background: #f14c4c;
            color: white;
        }

        .sync-indicator.unknown {
            background: var(--vscode-input-background);
            color: var(--vscode-input-foreground);
        }
        
        .checkbox-group {
            display: flex;
            flex-wrap: wrap;
            gap: 8px;
        }
        
        .checkbox-item {
            display: flex;
            align-items: center;
            margin-right: 16px;
        }
        
        .checkbox-item input {
            margin-right: 4px;
        }
    </style>
</head>
<body>
    <div class="config-form">
        <h2>🌐 多云存储配置</h2>
        
        <!-- 云存储提供商选择 -->
        <div class="form-group">
            <label class="form-label">云存储提供商</label>
            <select id="provider" class="form-select">
                <option value="oss">阿里云 OSS</option>
                <option value="cos">腾讯云 COS</option>
                <option value="s3">AWS S3</option>
                <option value="obs">华为云 OBS</option>
            </select>
        </div>

        <!-- 通用配置 -->
        <div class="provider-section">
            <div class="provider-title">📋 通用配置</div>
            
            <div class="form-group">
                <label class="form-label">CDN域名 *</label>
                <input type="text" id="publicPath" class="form-input" 
                       placeholder="https://cdn.example.com/" required>
            </div>
            
            <div class="form-group">
                <label class="form-label">文件扩展名 *</label>
                <div class="checkbox-group">
                    <div class="checkbox-item">
                        <input type="checkbox" id="ext-png" value="png" checked>
                        <label for="ext-png">PNG</label>
                    </div>
                    <div class="checkbox-item">
                        <input type="checkbox" id="ext-jpg" value="jpg" checked>
                        <label for="ext-jpg">JPG</label>
                    </div>
                    <div class="checkbox-item">
                        <input type="checkbox" id="ext-jpeg" value="jpeg" checked>
                        <label for="ext-jpeg">JPEG</label>
                    </div>
                    <div class="checkbox-item">
                        <input type="checkbox" id="ext-gif" value="gif" checked>
                        <label for="ext-gif">GIF</label>
                    </div>
                    <div class="checkbox-item">
                        <input type="checkbox" id="ext-svg" value="svg" checked>
                        <label for="ext-svg">SVG</label>
                    </div>
                    <div class="checkbox-item">
                        <input type="checkbox" id="ext-webp" value="webp">
                        <label for="ext-webp">WebP</label>
                    </div>
                    <div class="checkbox-item">
                        <input type="checkbox" id="ext-mp4" value="mp4">
                        <label for="ext-mp4">MP4</label>
                    </div>
                    <div class="checkbox-item">
                        <input type="checkbox" id="ext-webm" value="webm">
                        <label for="ext-webm">WebM</label>
                    </div>
                </div>
            </div>
            
            <div class="form-group">
                <label class="form-label">路径模板</label>
                <input type="text" id="prefix" class="form-input" 
                       value="assets/[hash:8].[ext]" placeholder="assets/[hash:8].[ext]">
            </div>
            
            <div class="form-group">
                <label class="form-label">最大并发数</label>
                <input type="number" id="maxConcurrency" class="form-input" 
                       value="3" min="1" max="10">
            </div>
        </div>

        <!-- 阿里云OSS配置 -->
        <div id="oss-config" class="provider-section">
            <div class="provider-title">☁️ 阿里云 OSS 配置</div>
            
            <div class="form-group">
                <label class="form-label">Access Key ID *</label>
                <input type="password" id="oss-accessKeyId" class="form-input" required>
            </div>
            
            <div class="form-group">
                <label class="form-label">Access Key Secret *</label>
                <input type="password" id="oss-accessKeySecret" class="form-input" required>
            </div>
            
            <div class="form-group">
                <label class="form-label">存储桶名称 *</label>
                <input type="text" id="oss-bucket" class="form-input" required>
            </div>
            
            <div class="form-group">
                <label class="form-label">地域 *</label>
                <select id="oss-region" class="form-select">
                    <option value="oss-cn-hangzhou">华东1（杭州）</option>
                    <option value="oss-cn-shanghai">华东2（上海）</option>
                    <option value="oss-cn-beijing">华北2（北京）</option>
                    <option value="oss-cn-shenzhen">华南1（深圳）</option>
                    <option value="oss-cn-guangzhou">华南1（广州）</option>
                    <option value="oss-cn-chengdu">西南1（成都）</option>
                </select>
            </div>
        </div>

        <!-- 腾讯云COS配置 -->
        <div id="cos-config" class="provider-section hidden">
            <div class="provider-title">☁️ 腾讯云 COS 配置</div>
            
            <div class="form-group">
                <label class="form-label">Secret ID *</label>
                <input type="password" id="cos-secretId" class="form-input" required>
            </div>
            
            <div class="form-group">
                <label class="form-label">Secret Key *</label>
                <input type="password" id="cos-secretKey" class="form-input" required>
            </div>
            
            <div class="form-group">
                <label class="form-label">存储桶名称 *</label>
                <input type="text" id="cos-bucket" class="form-input" required>
            </div>
            
            <div class="form-group">
                <label class="form-label">地域 *</label>
                <select id="cos-region" class="form-select">
                    <option value="ap-beijing">北京</option>
                    <option value="ap-shanghai">上海</option>
                    <option value="ap-guangzhou">广州</option>
                    <option value="ap-chengdu">成都</option>
                    <option value="ap-chongqing">重庆</option>
                    <option value="ap-nanjing">南京</option>
                </select>
            </div>
        </div>

        <!-- AWS S3配置 -->
        <div id="s3-config" class="provider-section hidden">
            <div class="provider-title">☁️ AWS S3 配置</div>
            
            <div class="form-group">
                <label class="form-label">Access Key ID *</label>
                <input type="password" id="s3-accessKeyId" class="form-input" required>
            </div>
            
            <div class="form-group">
                <label class="form-label">Secret Access Key *</label>
                <input type="password" id="s3-secretAccessKey" class="form-input" required>
            </div>
            
            <div class="form-group">
                <label class="form-label">存储桶名称 *</label>
                <input type="text" id="s3-bucket" class="form-input" required>
            </div>
            
            <div class="form-group">
                <label class="form-label">地域 *</label>
                <select id="s3-region" class="form-select">
                    <option value="us-east-1">美国东部（弗吉尼亚）</option>
                    <option value="us-west-2">美国西部（俄勒冈）</option>
                    <option value="ap-southeast-1">亚太（新加坡）</option>
                    <option value="ap-northeast-1">亚太（东京）</option>
                    <option value="eu-west-1">欧洲（爱尔兰）</option>
                </select>
            </div>
        </div>

        <!-- 华为云OBS配置 -->
        <div id="obs-config" class="provider-section hidden">
            <div class="provider-title">☁️ 华为云 OBS 配置</div>
            
            <div class="form-group">
                <label class="form-label">Access Key ID *</label>
                <input type="password" id="obs-accessKeyId" class="form-input" required>
            </div>
            
            <div class="form-group">
                <label class="form-label">Secret Access Key *</label>
                <input type="password" id="obs-secretAccessKey" class="form-input" required>
            </div>
            
            <div class="form-group">
                <label class="form-label">存储桶名称 *</label>
                <input type="text" id="obs-bucket" class="form-input" required>
            </div>
            
            <div class="form-group">
                <label class="form-label">Endpoint *</label>
                <input type="text" id="obs-endpoint" class="form-input" 
                       placeholder="obs.cn-north-4.myhuaweicloud.com" required>
            </div>
        </div>

        <!-- Vite配置同步面板 -->
        <div class="provider-section">
            <div class="provider-title">🔄 Vite配置同步</div>
            <div id="config-sync-status" class="sync-status">
                <span class="status-icon">❓</span>
                <span class="status-text">检查中...</span>
            </div>
            <div class="sync-buttons">
                <button id="importFromVite" class="btn btn-secondary">从Vite导入</button>
                <button id="exportToVite" class="btn btn-secondary">导出到Vite</button>
                <button id="autoSync" class="btn btn-secondary">智能同步</button>
            </div>
            <div id="vite-config-info" class="config-info hidden">
                <div class="info-item">
                    <label>配置文件:</label>
                    <span id="config-path">-</span>
                </div>
                <div class="info-item">
                    <label>插件:</label>
                    <span id="plugin-name">-</span>
                </div>
                <div class="info-item">
                    <label>同步状态:</label>
                    <span id="sync-status" class="sync-indicator">-</span>
                </div>
            </div>
        </div>

        <!-- 操作按钮 -->
        <div class="form-group">
            <button id="testConnection" class="btn btn-secondary">
                <span class="status-indicator" id="connection-status"></span>
                测试连接
            </button>
            <button id="saveConfig" class="btn">保存配置</button>
            <button id="generateConfig" class="btn btn-secondary">生成配置代码</button>
        </div>

        <!-- 配置代码预览 -->
        <div id="config-preview" class="provider-section hidden">
            <div class="provider-title">📝 配置代码</div>
            <pre id="config-code" style="background: var(--vscode-textCodeBlock-background); padding: 12px; border-radius: 4px; font-family: var(--vscode-editor-font-family); overflow-x: auto;"></pre>
        </div>
    </div>

    <script>
        ${this.getWebviewScript()}
    </script>
</body>
</html>`;
    }

    private getWebviewScript(): string {
        return `
        const vscode = acquireVsCodeApi();
        
        // DOM元素
        const providerSelect = document.getElementById('provider');
        const providerSections = {
            oss: document.getElementById('oss-config'),
            cos: document.getElementById('cos-config'),
            s3: document.getElementById('s3-config'),
            obs: document.getElementById('obs-config')
        };
        
        // 事件监听
        providerSelect.addEventListener('change', handleProviderChange);
        document.getElementById('testConnection').addEventListener('click', testConnection);
        document.getElementById('saveConfig').addEventListener('click', saveConfig);
        document.getElementById('generateConfig').addEventListener('click', generateConfig);
        
        // 配置同步事件监听
        document.getElementById('importFromVite').addEventListener('click', importFromViteConfig);
        document.getElementById('exportToVite').addEventListener('click', exportToViteConfig);
        document.getElementById('autoSync').addEventListener('click', autoSyncConfigs);
        
        // 处理提供商切换
        function handleProviderChange() {
            const selectedProvider = providerSelect.value;
            
            // 隐藏所有提供商配置
            Object.values(providerSections).forEach(section => {
                section.classList.add('hidden');
            });
            
            // 显示选中的提供商配置
            if (providerSections[selectedProvider]) {
                providerSections[selectedProvider].classList.remove('hidden');
            }
        }
        
        // 消息管理器
        const MessageUI = {
            show: function(message, type = 'info') {
                this.hide(); // 先隐藏之前的消息
                
                const messageDiv = document.createElement('div');
                messageDiv.id = 'message-display';
                messageDiv.className = \`message-\${type}\`;
                messageDiv.style.cssText = \`
                    margin: 10px 0;
                    padding: 8px 12px;
                    border-radius: 4px;
                    font-size: 14px;
                    line-height: 1.4;
                    \${this.getTypeStyle(type)}
                \`;
                messageDiv.textContent = message;
                
                const container = document.querySelector('.form-group') || document.body;
                container.appendChild(messageDiv);
                
                // 5秒后自动隐藏
                setTimeout(() => this.hide(), 5000);
            },
            
            hide: function() {
                const existing = document.getElementById('message-display');
                if (existing) {
                    existing.remove();
                }
            },
            
            getTypeStyle: function(type) {
                const styles = {
                    info: 'background: #0e639c; color: white;',
                    success: 'background: #107c10; color: white;',
                    error: 'background: #f14c4c; color: white;',
                    warning: 'background: #ffb900; color: black;'
                };
                return styles[type] || styles.info;
            }
        };

        // 测试连接
        function testConnection() {
            console.log('=== 开始测试连接 ===');
            
            const config = collectFormData();
            const statusIndicator = document.getElementById('connection-status');
            const button = document.getElementById('testConnection');
            
            // 验证配置
            if (!validateConfig(config)) {
                MessageUI.show('请填写完整的配置信息', 'error');
                return;
            }
            
            // 设置测试中状态
            statusIndicator.className = 'status-indicator status-testing';
            button.disabled = true;
            button.innerHTML = '<span class="status-indicator status-testing" id="connection-status"></span>测试中...';
            MessageUI.show('正在测试连接...', 'info');
            
            console.log('发送测试连接消息');
            vscode.postMessage({
                command: 'testConnection',
                data: { config: config }
            });
        }
        
        // 显示消息的辅助函数
        function showMessage(message, type = 'info') {
            // 创建或更新消息显示区域
            let messageDiv = document.getElementById('message-area');
            if (!messageDiv) {
                messageDiv = document.createElement('div');
                messageDiv.id = 'message-area';
                messageDiv.style.cssText = \`
                    margin: 10px 0;
                    padding: 8px 12px;
                    border-radius: 4px;
                    font-size: 14px;
                \`;
                document.querySelector('.form-group').appendChild(messageDiv);
            }
            
            // 设置样式和内容
            const colors = {
                info: 'background: #0e639c; color: white;',
                error: 'background: #f14c4c; color: white;',
                success: 'background: #107c10; color: white;'
            };
            
            messageDiv.style.cssText += colors[type] || colors.info;
            messageDiv.textContent = message;
            
            // 3秒后隐藏消息
            setTimeout(() => {
                if (messageDiv.parentNode) {
                    messageDiv.remove();
                }
            }, 3000);
        }
        
        // 验证配置
        function validateConfig(config) {
            if (!config.provider || !config.publicPath) {
                return false;
            }
            
            switch (config.provider) {
                case 'oss':
                    return config.oss && config.oss.accessKeyId && config.oss.accessKeySecret && 
                           config.oss.bucket && config.oss.region;
                case 'cos':
                    return config.cos && config.cos.secretId && config.cos.secretKey && 
                           config.cos.bucket && config.cos.region;
                case 's3':
                    return config.s3 && config.s3.accessKeyId && config.s3.secretAccessKey && 
                           config.s3.bucket && config.s3.region;
                case 'obs':
                    return config.obs && config.obs.accessKeyId && config.obs.secretAccessKey && 
                           config.obs.bucket && config.obs.endpoint;
                default:
                    return false;
            }
        }
        
        // 保存配置
        function saveConfig() {
            const config = collectFormData();
            vscode.postMessage({
                command: 'saveConfig',
                config: config
            });
        }
        
        // 生成配置代码
        function generateConfig() {
            const config = collectFormData();
            const configCode = generateConfigCode(config);
            
            document.getElementById('config-code').textContent = configCode;
            document.getElementById('config-preview').classList.remove('hidden');
        }
        
        // 收集表单数据
        function collectFormData() {
            const provider = providerSelect.value;
            const config = {
                provider: provider,
                publicPath: document.getElementById('publicPath').value,
                prefix: document.getElementById('prefix').value,
                maxConcurrency: parseInt(document.getElementById('maxConcurrency').value),
                include: []
            };
            
            // 收集文件扩展名
            const checkboxes = document.querySelectorAll('.checkbox-item input[type="checkbox"]:checked');
            config.include = Array.from(checkboxes).map(cb => cb.value);
            
            // 收集提供商特定配置
            if (provider === 'oss') {
                config.oss = {
                    accessKeyId: document.getElementById('oss-accessKeyId').value,
                    accessKeySecret: document.getElementById('oss-accessKeySecret').value,
                    bucket: document.getElementById('oss-bucket').value,
                    region: document.getElementById('oss-region').value
                };
            } else if (provider === 'cos') {
                config.cos = {
                    secretId: document.getElementById('cos-secretId').value,
                    secretKey: document.getElementById('cos-secretKey').value,
                    bucket: document.getElementById('cos-bucket').value,
                    region: document.getElementById('cos-region').value
                };
            } else if (provider === 's3') {
                config.s3 = {
                    accessKeyId: document.getElementById('s3-accessKeyId').value,
                    secretAccessKey: document.getElementById('s3-secretAccessKey').value,
                    bucket: document.getElementById('s3-bucket').value,
                    region: document.getElementById('s3-region').value
                };
            } else if (provider === 'obs') {
                config.obs = {
                    accessKeyId: document.getElementById('obs-accessKeyId').value,
                    secretAccessKey: document.getElementById('obs-secretAccessKey').value,
                    bucket: document.getElementById('obs-bucket').value,
                    endpoint: document.getElementById('obs-endpoint').value
                };
            }
            
            return config;
        }
        
        // 生成配置代码
        function generateConfigCode(config) {
            const providerConfig = JSON.stringify(config, null, 2);
            return \`import { defineConfig } from 'vite'
import { createViteCloudPlugin } from 'vite-upload-assets-oss'

export default defineConfig({
  plugins: [
    createViteCloudPlugin(\${providerConfig})
  ]
})\`;
        }
        
        // 配置同步函数
        function importFromViteConfig() {
            MessageUI.show('正在从Vite配置导入...', 'info');
            vscode.postMessage({
                command: 'importFromVite'
            });
        }

        function exportToViteConfig() {
            const config = collectFormData();
            if (!validateConfig(config)) {
                MessageUI.show('请填写完整的配置信息', 'error');
                return;
            }
            
            MessageUI.show('正在导出到Vite配置...', 'info');
            vscode.postMessage({
                command: 'exportToVite',
                data: { config: config }
            });
        }

        function autoSyncConfigs() {
            const config = collectFormData();
            MessageUI.show('正在智能同步配置...', 'info');
            vscode.postMessage({
                command: 'syncConfigs',
                data: { direction: 'auto', config: config }
            });
        }

        function updateConfigStatus(status) {
            const statusElement = document.getElementById('config-sync-status');
            const statusIcon = statusElement.querySelector('.status-icon');
            const statusText = statusElement.querySelector('.status-text');
            const configInfo = document.getElementById('vite-config-info');
            
            if (status.hasViteConfig) {
                configInfo.classList.remove('hidden');
                document.getElementById('config-path').textContent = status.configPath || '-';
                document.getElementById('plugin-name').textContent = status.pluginName || '-';
                
                const syncIndicator = document.getElementById('sync-status');
                syncIndicator.className = \`sync-indicator \${status.syncStatus}\`;
                
                switch (status.syncStatus) {
                    case 'synced':
                        statusIcon.textContent = '✅';
                        statusText.textContent = '配置已同步';
                        syncIndicator.textContent = '已同步';
                        break;
                    case 'out-of-sync':
                        statusIcon.textContent = '⚠️';
                        statusText.textContent = '配置不同步';
                        syncIndicator.textContent = '不同步';
                        break;
                    case 'error':
                        statusIcon.textContent = '❌';
                        statusText.textContent = '同步错误';
                        syncIndicator.textContent = '错误';
                        break;
                    default:
                        statusIcon.textContent = '❓';
                        statusText.textContent = '状态未知';
                        syncIndicator.textContent = '未知';
                        break;
                }
            } else {
                configInfo.classList.add('hidden');
                statusIcon.textContent = '📄';
                statusText.textContent = status.hasCloudPlugin ? '找到Vite配置但无云存储插件' : '未找到Vite配置文件';
            }
        }

        // 监听来自扩展的消息
        window.addEventListener('message', event => {
            console.log('WebView收到消息:', event.data);
            const message = event.data;
            
            if (!message || !message.command) {
                console.error('无效的消息格式:', message);
                return;
            }
            
            switch (message.command) {
                case 'connectionTestResult':
                    console.log('处理连接测试结果');
                    handleConnectionTestResult(message.data);
                    break;
                case 'configSaved':
                    console.log('处理配置保存结果');
                    handleConfigSaved(message.data.success, message.data.message);
                    break;
                case 'loadConfig':
                    console.log('加载配置');
                    loadConfig(message.data.config);
                    break;
                case 'showMessage':
                    console.log('显示消息');
                    MessageUI.show(message.data.message, message.data.type);
                    break;
                case 'config-status':
                case 'config-status-changed':
                    console.log('更新配置状态');
                    updateConfigStatus(message.data);
                    break;
                case 'import-result':
                case 'export-result':
                case 'sync-result':
                    console.log('处理同步结果');
                    MessageUI.show(message.data.message, message.data.success ? 'success' : 'error');
                    if (message.data.success) {
                        // 重新检查配置状态
                        vscode.postMessage({ command: 'checkConfigStatus' });
                    }
                    break;
                case 'config-update':
                    console.log('配置已更新，重新加载');
                    if (message.data.config) {
                        loadConfig(message.data.config);
                        MessageUI.show(\`已从\${message.data.source}加载配置\`, 'success');
                    }
                    break;
                default:
                    console.warn('未知的消息命令:', message.command);
            }
        });
        
        // WebView就绪信号
        window.addEventListener('load', function() {
            vscode.postMessage({
                command: 'webviewReady'
            });
            
            // 检查配置状态
            setTimeout(() => {
                vscode.postMessage({ command: 'checkConfigStatus' });
            }, 500);
        });
        
        // 处理连接测试结果
        function handleConnectionTestResult(result) {
            console.log('收到连接测试结果:', result);
            
            const button = document.getElementById('testConnection');
            
            if (!button) {
                console.error('找不到按钮元素:', button);
                return;
            }
            
            // 恢复按钮状态和HTML结构
            button.disabled = false;
            
            if (result.success) {
                button.innerHTML = '<span class="status-indicator status-success" id="connection-status"></span>测试连接';
                const message = \`✅ 连接成功！提供商: \${result.provider}, 响应时间: \${result.responseTime}ms\`;
                MessageUI.show(message, 'success');
            } else {
                button.innerHTML = '<span class="status-indicator status-error" id="connection-status"></span>测试连接';
                const message = \`❌ 连接失败: \${result.message}\`;
                MessageUI.show(message, 'error');
            }
            
            console.log('显示测试结果完成');
        }
        
        // 处理配置保存结果
        function handleConfigSaved(success, message) {
            MessageUI.show(message, success ? 'success' : 'error');
        }
        
        // 加载配置
        function loadConfig(config) {
            if (!config) return;
            
            // 设置提供商
            providerSelect.value = config.provider;
            handleProviderChange();
            
            // 设置通用配置
            if (config.publicPath) document.getElementById('publicPath').value = config.publicPath;
            if (config.prefix) document.getElementById('prefix').value = config.prefix;
            if (config.maxConcurrency) document.getElementById('maxConcurrency').value = config.maxConcurrency;
            
            // 设置文件扩展名
            if (config.include) {
                document.querySelectorAll('.checkbox-item input[type="checkbox"]').forEach(cb => {
                    cb.checked = config.include.includes(cb.value);
                });
            }
            
            // 设置提供商特定配置
            if (config.provider === 'oss' && config.oss) {
                const oss = config.oss;
                if (oss.accessKeyId) document.getElementById('oss-accessKeyId').value = oss.accessKeyId;
                if (oss.accessKeySecret) document.getElementById('oss-accessKeySecret').value = oss.accessKeySecret;
                if (oss.bucket) document.getElementById('oss-bucket').value = oss.bucket;
                if (oss.region) document.getElementById('oss-region').value = oss.region;
            }
            // 其他提供商配置类似处理...
        }
        
        // 初始化
        handleProviderChange();
        
        // 请求加载当前配置和配置状态
        vscode.postMessage({ command: 'loadCurrentConfig' });
        vscode.postMessage({ command: 'checkConfigStatus' });
        `;
    }

    private async handleWebviewMessage(data: any): Promise<void> {
        switch (data.command) {
            case 'testConnection':
                await this.testConnection(data.config);
                break;
            case 'saveConfig':
                await this.saveConfig(data.config);
                break;
            case 'loadCurrentConfig':
                await this.loadCurrentConfig();
                break;
        }
    }

    private async testConnection(config: CloudConfig): Promise<void> {
        console.log('开始测试连接:', config.provider);
        
        try {
            const tester = new CloudConnectionTester();
            
            // 显示进度
            messageManager.showProgress(
                `正在测试${this.getProviderDisplayName(config.provider)}连接...`,
                async (progress) => {
                    progress.report({ message: '正在连接...', increment: 50 });
                    const result = await tester.testConnection(config);
                    progress.report({ message: '测试完成', increment: 50 });
                    return result;
                }
            ).then(result => {
                // 发送结果到WebView
                messageManager.postToWebView({
                    command: 'connectionTestResult',
                    data: result
                });
                
                // 同时显示VSCode通知
                const message = result.success 
                    ? `${this.getProviderDisplayName(result.provider)}连接成功 (${result.responseTime}ms)`
                    : `${this.getProviderDisplayName(result.provider)}连接失败: ${result.message}`;
                
                messageManager.showMessage({
                    message,
                    type: result.success ? 'success' : 'error'
                });
            });
            
        } catch (error) {
            console.error('连接测试错误:', error);
            
            const errorResult = {
                provider: config.provider,
                success: false,
                message: `测试连接失败: ${error}`,
                responseTime: 0
            };
            
            // 发送错误结果
            messageManager.postToWebView({
                command: 'connectionTestResult',
                data: errorResult
            });
            
            // 显示错误通知
            messageManager.showMessage({
                message: `测试连接失败: ${error}`,
                type: 'error'
            });
        }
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

    private async saveConfig(config: CloudConfig): Promise<void> {
        try {
            const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
            if (!workspaceFolder) {
                throw new Error('未找到工作区文件夹');
            }

            // 查找vite配置文件
            const configFiles = ['vite.config.ts', 'vite.config.js', 'vite.config.mts', 'vite.config.mjs'];
            let configPath: string | undefined;

            for (const fileName of configFiles) {
                const filePath = path.join(workspaceFolder.uri.fsPath, fileName);
                if (fs.existsSync(filePath)) {
                    configPath = filePath;
                    break;
                }
            }

            if (!configPath) {
                // 创建新的配置文件
                configPath = path.join(workspaceFolder.uri.fsPath, 'vite.config.ts');
                const configCode = this.generateViteConfig(config);
                fs.writeFileSync(configPath, configCode);
            } else {
                // 更新现有配置文件
                await this.updateViteConfig(configPath, config);
            }

            this._view?.webview.postMessage({
                command: 'configSaved',
                success: true,
                message: '配置保存成功！'
            });

            vscode.window.showInformationMessage('Vite配置已更新');
        } catch (error) {
            this._view?.webview.postMessage({
                command: 'configSaved',
                success: false,
                message: `保存配置失败: ${error}`
            });
        }
    }

    private generateViteConfig(config: CloudConfig): string {
        const configStr = JSON.stringify(config, null, 2);
        return `import { defineConfig } from 'vite'
import { createViteCloudPlugin } from 'vite-upload-assets-oss'

export default defineConfig({
  plugins: [
    createViteCloudPlugin(${configStr})
  ]
})
`;
    }

    private async updateViteConfig(configPath: string, config: CloudConfig): Promise<void> {
        // 这里可以实现更复杂的配置文件更新逻辑
        // 暂时使用简单的重写方式
        const configCode = this.generateViteConfig(config);
        fs.writeFileSync(configPath, configCode);
    }

    private async loadCurrentConfig(): Promise<void> {
        try {
            const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
            if (!workspaceFolder) return;

            // TODO: 从vite配置文件中解析当前配置
            // 这里暂时返回默认配置
            const defaultConfig: CloudConfig = {
                provider: 'oss',
                publicPath: '',
                include: ['png', 'jpg', 'jpeg', 'gif', 'svg'],
                prefix: 'assets/[hash:8].[ext]',
                maxConcurrency: 3,
                oss: {
                    accessKeyId: '',
                    accessKeySecret: '',
                    bucket: '',
                    region: 'oss-cn-hangzhou'
                }
            };

            this._view?.webview.postMessage({
                command: 'loadConfig',
                config: defaultConfig
            });
        } catch (error) {
            console.error('加载配置失败:', error);
        }
    }

    public async showConfigPanel(): Promise<void> {
        if (this._view) {
            this._view.show(true);
        }
    }

    public async updateConfiguration(): Promise<void> {
        // 配置变化时更新webview
        await this.loadCurrentConfig();
    }

    public async refreshConfig(): Promise<void> {
        // 刷新配置
        await this.loadCurrentConfig();
    }

    // 配置同步相关方法
    private async importFromViteConfig(): Promise<void> {
        try {
            const result = await this.configSyncService.importFromViteConfig();
            
            messageManager.postToWebView({
                command: 'import-result',
                data: result
            });

            if (result.success) {
                messageManager.showMessage({
                    message: result.message,
                    type: 'success'
                });
                // 重新加载配置
                await this.loadCurrentConfig();
            } else {
                messageManager.showMessage({
                    message: result.message,
                    type: 'error'
                });
            }
        } catch (error) {
            messageManager.showMessage({
                message: `导入配置失败: ${error}`,
                type: 'error'
            });
        }
    }

    private async exportToViteConfig(config: CloudConfig): Promise<void> {
        try {
            const result = await this.configSyncService.exportToViteConfig(config);
            
            messageManager.postToWebView({
                command: 'export-result',
                data: result
            });

            if (result.success) {
                messageManager.showMessage({
                    message: result.message,
                    type: 'success'
                });
            } else {
                messageManager.showMessage({
                    message: result.message,
                    type: 'error'
                });
            }
        } catch (error) {
            messageManager.showMessage({
                message: `导出配置失败: ${error}`,
                type: 'error'
            });
        }
    }

    private async checkConfigStatus(): Promise<void> {
        try {
            const status = await this.configSyncService.getConfigStatus();
            
            messageManager.postToWebView({
                command: 'config-status',
                data: status
            });
        } catch (error) {
            messageManager.showMessage({
                message: `检查配置状态失败: ${error}`,
                type: 'error'
            });
        }
    }

    private async syncConfigs(direction: 'import' | 'export' | 'auto', config?: CloudConfig): Promise<void> {
        try {
            const result = await this.configSyncService.syncConfigs(direction, config);
            
            messageManager.postToWebView({
                command: 'sync-result',
                data: result
            });

            if (result.success) {
                messageManager.showMessage({
                    message: result.message,
                    type: 'success'
                });
                // 重新加载配置
                await this.loadCurrentConfig();
                await this.checkConfigStatus();
            } else {
                messageManager.showMessage({
                    message: result.message,
                    type: 'error'
                });
            }
        } catch (error) {
            messageManager.showMessage({
                message: `同步配置失败: ${error}`,
                type: 'error'
            });
        }
    }

    private async notifyConfigStatusChanged(status: ConfigStatus): Promise<void> {
        messageManager.postToWebView({
            command: 'config-status-changed',
            data: status
        });
    }

    public dispose(): void {
        if (this.configSyncService) {
            this.configSyncService.dispose();
        }
    }
}