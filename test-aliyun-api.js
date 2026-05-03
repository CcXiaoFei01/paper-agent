// 测试阿里云百炼 API
// 使用方法：node test-aliyun-api.js

require('dotenv').config({ path: '.env.local' });

const API_KEY = process.env.LLM_API_KEY;
const BASE_URL = process.env.LLM_BASE_URL || 'https://dashscope.aliyuncs.com/compatible-mode/v1';
const MODEL = process.env.LLM_MODEL || 'qwen-plus';

console.log('=== 测试阿里云百炼 API ===\n');

if (!API_KEY) {
  console.error('❌ 错误：未找到 API Key，请检查 .env.local 文件');
  process.exit(1);
}

console.log(`API Key: ${API_KEY.substring(0, 10)}...`);
console.log(`模型: ${MODEL}`);
console.log(`Base URL: ${BASE_URL}\n`);

async function testAPI() {
  try {
    console.log('发送请求...\n');

    const response = await fetch(`${BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          {
            role: 'user',
            content: '请用 JSON 格式回答：{"ok":true, "message":"API 测试成功"}'
          }
        ],
        response_format: {
          type: 'json_object'
        }
      })
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`HTTP ${response.status}: ${errorText}`);
    }

    const data = await response.json();

    console.log('✅ API 调用成功！\n');
    console.log('返回结果：');
    console.log(JSON.stringify(data, null, 2));

    console.log('\n使用情况：');
    console.log(`- 输入 tokens: ${data.usage?.prompt_tokens || 0}`);
    console.log(`- 输出 tokens: ${data.usage?.completion_tokens || 0}`);
    console.log(`- 总计 tokens: ${data.usage?.total_tokens || 0}`);

    console.log('\n模型回复内容：');
    console.log(data.choices[0]?.message?.content || '无内容');

  } catch (error) {
    console.error('\n❌ API 调用失败！');
    console.error('错误信息：', error.message);
  }
}

testAPI();
