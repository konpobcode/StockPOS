// bun run dev: Tailwind CSS watcher + server that restarts when server code changes.
// The React app itself reloads in the browser by Bun's hot reloading.
const css = ['tailwindcss', '-i', 'src/web/styles/tailwind.css', '-o', 'src/web/styles/app.gen.css']

await Bun.spawn([process.execPath, 'x', ...css], { stdout: 'inherit', stderr: 'inherit' }).exited
const watcher = Bun.spawn([process.execPath, 'x', ...css, '--watch'], { stdout: 'ignore', stderr: 'inherit' })
const server = Bun.spawn([process.execPath, '--watch', 'src/server/index.ts', ...process.argv.slice(2)], { stdout: 'inherit', stderr: 'inherit' })

const stop = () => {
  watcher.kill()
  server.kill()
  process.exit(0)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
await server.exited
watcher.kill()
