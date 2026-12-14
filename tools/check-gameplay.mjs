// 保留旧入口，命令行和开发指南复用同一份实战清单。
process.argv.splice(2,0,'test','gameplay');
await import('./lab.mjs');
