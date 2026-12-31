// Page title and description for the public surfaces. The library's
// script and author pages are meant to be found from outside — a
// search engine landing on them reads the title and the meta
// description, so both name the script and its author instead of
// repeating the app's generic title. The chart surface never calls
// this; its title stays the app title.
export function setPageMeta(title: string, description: string): void {
  document.title = title
  setMeta('description', description)
  setMeta('og:title', title, 'property')
  setMeta('og:description', description, 'property')
}

function setMeta(name: string, content: string, attribute: 'name' | 'property' = 'name'): void {
  let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${name}"]`)
  if (element === null) {
    element = document.createElement('meta')
    element.setAttribute(attribute, name)
    document.head.append(element)
  }
  element.setAttribute('content', content)
}
