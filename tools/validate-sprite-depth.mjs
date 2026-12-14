// 混排普通与摆动部件，直接从 WebGL2 读取重叠区域。覆盖剑梭被摆动尾羽盖住的情况。
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
const browser=await puppeteer.launch({
  executablePath:process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless:true, pipe:true,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'],
});
try {
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(process.argv[2] ?? 'http://127.0.0.1:5173/');
  await page.waitForFunction(()=>window.__game?.state==='title',{timeout:60000});
  const result=await page.evaluate(()=>{
    const {sprites,gl}=window.__game.r;
    const layer=sprites.layer(1);
    const draw=gl.drawArraysInstanced.bind(gl);
    const calls=[];
    gl.drawArraysInstanced=(mode,offset,vertices,instances)=>{
      calls.push([vertices,instances]);
      draw(mode,offset,vertices,instances);
    };
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.viewport(0,0,96,128);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    const read=()=>{
      gl.clearColor(0,0,0,1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      sprites.draw(layer);
      const pixel=new Uint8Array(4);
      gl.readPixels(48,64,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
      layer.clear();
      return Array.from(pixel);
    };
    const add=(channel,moving=false)=>layer.add('festival_lamp',{
      x:450,y:600,sx:5,sy:5,glow:0,r:+(channel===0),g:+(channel===1),b:+(channel===2),
      deform:moving ? {breath:.02} : undefined,
    });
    add(0,true); add(1);
    const above=read();
    add(0); add(1,true);
    const below=read();
    add(2); add(0,true); add(1);
    const three=read();
    add(1);
    const plain=read();
    return {above,below,three,plain,calls,error:gl.getError()};
  });
  console.log(result);
  for (const row of [result.above,result.below,result.three,result.plain]) {
    assert.ok(row[1]>12 && row[0]<=1 && row[2]<=1,'最后入队的绿色精灵被覆盖');
  }
  assert.deepEqual(result.calls,[[26,2],[26,2],[26,3],[4,1]]);
  assert.equal(result.error,0);
  assert.deepEqual(errors,[]);
} finally {await browser.close();}
