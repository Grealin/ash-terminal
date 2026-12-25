// yarn build 后运行 yarn electron doc-preview.cjs；截图仅写入 out/，不会覆盖 README 资源。
/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/explicit-function-return-type -- Electron 直接执行的 CommonJS 脚本 */
const { app, BrowserWindow } = require('electron'),
  fs = require('fs'),
  assert = require('assert/strict')
app.commandLine.appendSwitch('force-device-scale-factor', '1.25')
app
  .whenReady()
  .then(async () => {
    const w = new BrowserWindow({
      width: 1480,
      height: 960,
      show: false,
      frame: false,
      webPreferences: {
        preload: __dirname + '/doc-preview-preload.cjs',
        sandbox: true,
        contextIsolation: true,
        backgroundThrottling: false
      }
    })
    const c = w.webContents,
      run = (s) => c.executeJavaScript(s),
      wait = () => run('document.fonts.ready.then(()=>new Promise(r=>setTimeout(r,360)))')
    c.on('console-message', (e) => {
      if (e.level === 'error') console.log(e.message.slice(0, 100))
    })
    const click = async (s) => {
      await run(s + '.click()')
      await wait()
    }
    const button = (text) =>
      click(
        `[...document.querySelectorAll('.ai-panel button')].find(b=>b.offsetHeight&&b.innerText.trim()===${JSON.stringify(text)})`
      )
    const shot = async (n, rect) => {
      await wait()
      await c.capturePage()
      await wait()
      await c.capturePage()
      await wait()
      const img = await c.capturePage(rect, { stayHidden: true })
      const data = img.toPNG()
      assert(data.length > 10000)
      console.log(n, img.getSize(), data.length)
      fs.writeFileSync('out/doc-0' + n + '.png', data)
    }
    const load = async (theme) => {
      await w.loadFile('out/renderer/index.html', { search: theme })
      await wait()
      assert(await run(`document.body.innerText.includes('新建会话')`))
    }
    await load('dark')
    for (let i = 0; i < 4; i++)
      await run(
        `document.querySelector('[role=separator]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))`
      )
    await wait()
    for (const name of ['CentOS', 'Debian'])
      await click(`document.querySelector('button[aria-label^="连接 ${name}"]')`)
    await run(
      `{const set=(el,v)=>{Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}))};set([...document.querySelectorAll('.ai-composer textarea')].find(e=>e.offsetWidth),'请帮我查看日志目录占用了多少空间。');set([...document.querySelectorAll('textarea')].find(e=>e.offsetWidth&&e.placeholder.includes('批量命令')),'uptime\\ndf -h /\\nfree -h')}`
    )
    await wait()
    await click(
      `[...document.querySelectorAll('button[aria-label="发送消息"]')].find(e=>e.offsetWidth)`
    )
    const panel = await run(
      `(()=>{const r=[...document.querySelectorAll('.ai-panel')].find(e=>e.offsetWidth).getBoundingClientRect();return {x:0,y:Math.round(r.y),width:Math.round(r.width),height:Math.round(r.height)}})()`
    )
    assert(await run(`document.body.innerText.includes('需要批准')`))
    await shot(2, panel)
    await button('批准')
    assert(await run(`document.body.innerText.includes('412 MB')`))
    await shot(1)
    await shot(3, panel)
    await button('历史')
    await shot(4, panel)
    await button('设置')
    await shot(5, panel)
    await button('自动批准')
    await shot(6, panel)
    await button('提示词')
    await shot(7, panel)
    await load('light')
    await shot(9)
    await click(`document.querySelector('[popovertarget="popover-settings"]')`)
    await click(`document.querySelector('#popover-settings button')`)
    await shot(
      8,
      await run(
        `(()=>{const r=document.querySelector('main div.fixed.inset-0 > div').getBoundingClientRect();return {x:Math.floor(r.x-32),y:Math.floor(r.y-32),width:Math.ceil(r.width+64),height:Math.ceil(r.height+64)}})()`
      )
    )
    app.exit(0)
  })
  .catch((e) => {
    console.error(e)
    app.exit(1)
  })
