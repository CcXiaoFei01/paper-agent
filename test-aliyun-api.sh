#!/bin/bash
# 测试阿里云百炼 API
# 使用方法：bash test-aliyun-api.sh

echo "=== 测试阿里云百炼 API ==="
echo ""

# 从 .env.local 读取 API Key
API_KEY=$(grep "LLM_API_KEY=" .env.local | cut -d '=' -f2)

if [ -z "$API_KEY" ]; then
  echo "❌ 错误：未找到 API Key，请检查 .env.local 文件"
  exit 1
fi

echo "API Key: ${API_KEY:0:10}..."
echo ""
echo "发送请求..."
echo ""

curl -X POST "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions" \
  -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "qwen-plus",
    "messages": [
      {
        "role": "user",
        "content": "请用 JSON 格式回答：{\"ok\":true, \"message\":\"API 测试成功\"}"
      }
    ],
    "response_format": {
      "type": "json_object"
    }
  }' | jq '.'

echo ""
echo "测试完成！"
