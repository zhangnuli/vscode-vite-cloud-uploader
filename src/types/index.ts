/**
 * 类型定义
 */

// 云存储提供商类型
export type CloudProvider = 'oss' | 'cos' | 's3' | 'obs';

// 基础云存储配置
export interface BaseCloudConfig {
  provider: CloudProvider;
  include: string[];
  exclude?: string[];
  publicPath: string;
  prefix?: string;
  minSize?: number;
  maxConcurrency?: number;
  dev?: boolean;
  verbose?: boolean;
  cache?: boolean;
  cacheFile?: string;
}

// 阿里云OSS配置
export interface OSSConfig extends BaseCloudConfig {
  provider: 'oss';
  oss: {
    accessKeyId: string;
    accessKeySecret: string;
    bucket: string;
    region: string;
    endpoint?: string;
    secure?: boolean;
    timeout?: number;
  };
}

// 腾讯云COS配置
export interface COSConfig extends BaseCloudConfig {
  provider: 'cos';
  cos: {
    secretId: string;
    secretKey: string;
    bucket: string;
    region: string;
    protocol?: 'http' | 'https';
    domain?: string;
    timeout?: number;
  };
}

// AWS S3配置
export interface S3Config extends BaseCloudConfig {
  provider: 's3';
  s3: {
    accessKeyId: string;
    secretAccessKey: string;
    bucket: string;
    region: string;
    endpoint?: string;
    s3ForcePathStyle?: boolean;
    signatureVersion?: string;
    timeout?: number;
  };
}

// 华为云OBS配置
export interface OBSConfig extends BaseCloudConfig {
  provider: 'obs';
  obs: {
    accessKeyId: string;
    secretAccessKey: string;
    bucket: string;
    endpoint: string;
    signature?: string;
    timeout?: number;
  };
}

// 联合类型
export type CloudConfig = OSSConfig | COSConfig | S3Config | OBSConfig;

// 上传状态
export interface UploadStatus {
  provider: CloudProvider;
  status: 'idle' | 'uploading' | 'success' | 'error';
  progress?: number;
  uploadedFiles?: number;
  totalFiles?: number;
  totalSize?: number;
  errors?: string[];
  startTime?: Date;
  endTime?: Date;
}

// 连接测试结果
export interface ConnectionTestResult {
  provider: CloudProvider;
  success: boolean;
  message: string;
  responseTime?: number;
  bucket?: string;
  region?: string;
}

// 日志条目
export interface LogEntry {
  timestamp: Date;
  level: 'info' | 'warn' | 'error' | 'success';
  provider: CloudProvider;
  message: string;
  details?: any;
}

// Vite配置检测结果
export interface ViteConfigDetection {
  found: boolean;
  configPath?: string;
  hasCloudPlugin?: boolean;
  currentConfig?: CloudConfig;
  issues?: string[];
}

// 树视图项目类型
export interface TreeItem {
  id: string;
  label: string;
  description?: string;
  tooltip?: string;
  iconPath?: string;
  contextValue?: string;
  children?: TreeItem[];
  command?: {
    command: string;
    title: string;
    arguments?: any[];
  };
}