/**
 * 外部模块类型声明
 */

declare module 'ali-oss' {
  interface OSSOptions {
    accessKeyId: string;
    accessKeySecret: string;
    bucket: string;
    region: string;
    endpoint?: string;
    secure?: boolean;
    timeout?: number;
  }

  class OSS {
    constructor(options: OSSOptions);
    getBucketInfo(): Promise<any>;
  }

  export = OSS;
}

declare module 'cos-nodejs-sdk-v5' {
  interface COSOptions {
    SecretId: string;
    SecretKey: string;
  }

  interface HeadBucketParams {
    Bucket: string;
    Region: string;
  }

  class COS {
    constructor(options: COSOptions);
    headBucket(params: HeadBucketParams, callback: (err: any, data: any) => void): void;
  }

  export = COS;
}

declare module 'aws-sdk' {
  interface AWSConfig {
    accessKeyId: string;
    secretAccessKey: string;
    region: string;
    signatureVersion?: string;
  }

  interface S3Options {
    endpoint?: string;
    s3ForcePathStyle?: boolean;
    httpOptions?: {
      timeout?: number;
    };
  }

  interface HeadBucketRequest {
    Bucket: string;
  }

  class S3 {
    constructor(options?: S3Options);
    headBucket(params: HeadBucketRequest): {
      promise(): Promise<any>;
    };
  }

  export const config: {
    update(options: AWSConfig): void;
  };

  export { S3 };
}

declare module 'esdk-obs-nodejs' {
  interface OBSOptions {
    access_key_id: string;
    secret_access_key: string;
    server: string;
    signature?: string;
    timeout?: number;
  }

  interface GetBucketMetadataParams {
    Bucket: string;
  }

  class OBSClient {
    constructor(options: OBSOptions);
    getBucketMetadata(params: GetBucketMetadataParams, callback: (err: any, result: any) => void): void;
  }

  export = OBSClient;
}