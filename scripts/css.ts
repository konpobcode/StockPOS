// bun run css: builds the Tailwind CSS once (minified), used by start, reset-program and build.
// Quiet unless something goes wrong, so the .bat windows only show what the shop needs to read.
const result = Bun.spawnSync([process.execPath, 'x', 'tailwindcss', '-i', 'src/web/styles/tailwind.css', '-o', 'src/web/styles/app.gen.css', '--minify'], {
  stdout: 'pipe',
  stderr: 'pipe',
})
if (result.exitCode !== 0) {
  process.stdout.write(result.stdout)
  process.stderr.write(result.stderr)
}
process.exit(result.exitCode)
