// CSS Modules: class names are exported in camelCase (see localsConvention).
declare module '*.module.css' {
  const classes: Readonly<Record<string, string>>
  export default classes
}
