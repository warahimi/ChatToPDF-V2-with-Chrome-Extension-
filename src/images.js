import { isSvgSource } from './diagrams.js'

// The editor shows readable Markdown references instead of long base64 blobs.
// Only the current dialog owns this temporary mapping.
export class InlineImages {
  #sources = new Map()

  compact(text) {
    return text.replace(
      /(!\[[^\]\n]*\]\()(data:image\/(?:png|gif|jpe?g|webp);base64,[a-z0-9+/=]+)\)/gi,
      (_, lead, data) => {
        const key = 'local-image-' + (this.#sources.size + 1)
        this.#sources.set(key, data)
        return lead + key + ')'
      },
    )
  }

  expand(text) {
    return text.replace(/(!\[[^\]\n]*\]\()(local-image-\d+)\)/g, (match, lead, key) =>
      this.#sources.has(key) ? lead + this.#sources.get(key) + ')' : match,
    )
  }
}

export function isImage(file) {
  return /^image\/(png|jpeg|gif|webp)$/i.test(file?.type || '')
}

export async function imageMarkdown(file) {
  if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)) {
    if (file.size > 5e6) throw new Error('Choose an SVG file smaller than 5 MB.')
    const xml = (await file.text()).trim()
    if (!isSvgSource(xml)) throw new Error('Choose a complete SVG drawing.')
    const fence = '`'.repeat(Math.max(3, ...Array.from(xml.matchAll(/`+/g), (m) => m[0].length + 1)))
    return '\n\n' + fence + 'svg\n' + xml + '\n' + fence + '\n\n'
  }
  if (!isImage(file)) throw new Error('Choose a PNG, JPEG, GIF, or WebP image.')
  if (file.size > 15e6) throw new Error('Choose an image smaller than 15 MB.')
  const data = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error('Unable to open this image.'))
    reader.readAsDataURL(file)
  })
  const alt = file.name.replace(/[\[\]\\\r\n]/g, '').slice(0, 100) || 'Image'
  return '\n\n![' + alt + '](' + data + ')\n\n'
}
