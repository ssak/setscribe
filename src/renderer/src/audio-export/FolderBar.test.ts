import { describe, expect, it } from 'vitest'
import { splitPath } from './FolderBar'

describe('splitPath', () => {
  it.each([
    ['/music/gd77-05-08', 'gd77-05-08', '/music'],
    ['/music/gd77-05-08/', 'gd77-05-08', '/music'],
    ['/show', 'show', '/'],
    ['M:\\Dead\\gd85', 'gd85', 'M:\\Dead'],
    ['show', 'show', '']
  ])('splits %s', (path, name, parent) => {
    expect(splitPath(path)).toEqual({ name, parent })
  })
})
