// 仅由 execute 为私有进程组预加载。主控异常退出时，混音、转码等孙进程也需要收到终止信号。
if (process.channel) {
  process.once('disconnect', () => {
    if (process.platform !== 'win32') {
      // 只给以本进程 PID 为组长的组发信号，避免波及用户的终端和浏览器。
      try { process.kill(-process.pid, 'SIGTERM'); } catch (e) { if (e.code !== 'ESRCH') throw e; }
    }
    // 触发 Puppeteer 为脱离本进程组的浏览器注册的退出清理。
    process.exit(130);
  });
  process.channel.unref();
}
