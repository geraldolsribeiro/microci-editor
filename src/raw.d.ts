// Vite raw imports (`import x from './file?raw'`) are not covered by the
// configured TS types; declare the module shape used by the help fragments.
declare module '*?raw' {
  const content: string
  export default content
}