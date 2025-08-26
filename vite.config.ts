import { defineConfig } from 'vite'
import { createViteCloudPlugin } from 'vite-upload-assets-oss'

export default defineConfig({
  plugins: [
    createViteCloudPlugin({
  "provider": "cos",
  "publicPath": "https://hdoss.hdsite.com.cn/",
  "prefix": "assets/[hash:8].[ext]",
  "maxConcurrency": 3,
  "include": [
    "png",
    "jpg",
    "jpeg",
    "gif",
    "svg"
  ],
  "cos": {
    "secretId": "212",
    "secretKey": "2323",
    "bucket": "323",
    "region": "ap-beijing"
  }
})
  ]
})
