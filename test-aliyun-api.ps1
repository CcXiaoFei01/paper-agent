# 测试阿里云百炼 API
# 使用方法：在 PowerShell 中运行 .\test-aliyun-api.ps1

Write-Host "=== 测试阿里云百炼 API ===" -ForegroundColor Green

# 从 .env.local 读取 API Key
$envContent = Get-Content .env.local
$apiKey = ($envContent | Select-String "LLM_API_KEY=(.+)").Matches.Groups[1].Value

if (-not $apiKey) {
    Write-Host "错误：未找到 API Key，请检查 .env.local 文件" -ForegroundColor Red
    exit 1
}

Write-Host "API Key: $($apiKey.Substring(0, 10))..." -ForegroundColor Cyan

# 设置请求头
$headers = @{
    Authorization = "Bearer $apiKey"
    "Content-Type" = "application/json"
}

# 设置请求体
$body = @{
    model = "qwen-plus"
    messages = @(
        @{
            role = "user"
            content = "请用 JSON 格式回答：{`"ok`":true, `"message`":`"API 测试成功`"}"
        }
    )
    response_format = @{
        type = "json_object"
    }
} | ConvertTo-Json -Depth 10

Write-Host "`n发送请求到: https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions" -ForegroundColor Yellow

try {
    $response = Invoke-RestMethod `
        -Uri "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions" `
        -Method Post `
        -Headers $headers `
        -Body $body

    Write-Host "`n✅ API 调用成功！" -ForegroundColor Green
    Write-Host "`n返回结果：" -ForegroundColor Cyan
    $response | ConvertTo-Json -Depth 10 | Write-Host

    Write-Host "`n使用情况：" -ForegroundColor Yellow
    Write-Host "- 输入 tokens: $($response.usage.prompt_tokens)"
    Write-Host "- 输出 tokens: $($response.usage.completion_tokens)"
    Write-Host "- 总计 tokens: $($response.usage.total_tokens)"

    Write-Host "`n模型回复内容：" -ForegroundColor Magenta
    Write-Host $response.choices[0].message.content

} catch {
    Write-Host "`n❌ API 调用失败！" -ForegroundColor Red
    Write-Host "错误信息：$($_.Exception.Message)" -ForegroundColor Red

    if ($_.Exception.Response) {
        $reader = New-Object System.IO.StreamReader($_.Exception.Response.GetResponseStream())
        $errorBody = $reader.ReadToEnd()
        Write-Host "`n详细错误：" -ForegroundColor Red
        Write-Host $errorBody
    }
}
