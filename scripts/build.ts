// bun run build                      -> dist/stock-pos.exe for this computer
// bun run build bun-darwin-arm64     -> for a Mac with Apple chip (also bun-linux-x64, bun-windows-x64, ...)
//
// One file that holds the server, the web app and the fonts. Double-click it: the shop opens
// in the browser, and the data is kept in a "data" folder next to the program.
import { rmSync } from 'node:fs'

const css = Bun.spawnSync([process.execPath, 'x', 'tailwindcss', '-i', 'src/web/styles/tailwind.css', '-o', 'src/web/styles/app.gen.css', '--minify'], {
  stdout: 'inherit',
  stderr: 'inherit',
})
if (css.exitCode !== 0) process.exit(css.exitCode)

const target = process.argv[2] as Bun.Build.CompileTarget | undefined
rmSync('dist', { recursive: true, force: true })

const result = await Bun.build({
  entrypoints: ['src/server/index.ts'],
  compile: {
    outfile: 'dist/stock-pos',
    ...(target ? { target } : {}),
    // the shop's settings live in the data folder, not in files next to the program
    autoloadDotenv: false,
    autoloadBunfig: false,
  },
  // Elysia reads the code of each handler (names and line breaks) to decide what to prepare,
  // e.g. the login cookie. Squeezing out whitespace hid it, and every page after login failed.
  minify: { whitespace: false, syntax: true, identifiers: false },
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
})

if (!result.success) {
  for (const log of result.logs) console.error(log)
  process.exit(1)
}
// the size of the finished program on disk (output.size is only the bundled code inside it)
for (const output of result.outputs) console.log(`สร้างไฟล์แล้ว: ${output.path} (${(Bun.file(output.path).size / 1024 / 1024).toFixed(1)} MB)`)

// double-click helpers next to the program (Windows); chcp 65001 shows Thai in the console
if (!target || target.includes('windows')) {
  const bat = (command: string, env = '') => ['@echo off', 'chcp 65001 >nul', ...(env ? [`set "${env}"`] : []), `"%~dp0stock-pos.exe" ${command}`.trimEnd(), 'pause', ''].join('\r\n')
  await Bun.write('dist/reset-password.bat', bat('reset-password'))
  await Bun.write('dist/reset-program.bat', bat('reset-program'))
  await Bun.write('dist/start-tablet.bat', bat('', 'HOST=0.0.0.0'))
  console.log('สร้างไฟล์แล้ว: dist/reset-password.bat (ลืมรหัสผ่าน), dist/reset-program.bat (เปิดโปรแกรมใหม่ / ล้างข้อมูลเริ่มใหม่), dist/start-tablet.bat (ให้แท็บเล็ตในวง Wi-Fi เดียวกันใช้ได้)')
}
