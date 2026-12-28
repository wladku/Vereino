// Minimal template runtime of the visual refresh mockup. It has no dependencies.
// A screen is a <template> plus a class with `state` and `renderVals()`. In a template:
//   {{ name.path }}                      a value from renderVals()
//   <x-if value="{{ flag }}">            keeps its children when the value is truthy
//   <x-for list="{{ items }}" as="item"> repeats its children
//   onclick / onchange / onkeydown       take a function from renderVals()
'use strict'

class Screen {
  constructor(mount, template) {
    this.mount = mount
    this.template = template
    this.state = {}
    this.props = {}
  }

  setState(patch) {
    this.state = { ...this.state, ...patch }
    this.update()
  }

  update() {
    const next = document.createElement('div')
    appendChildren(next, this.template.childNodes, this.renderVals())
    morphChildren(this.mount, next)
  }
}

const HOLE = /\{\{\s*([\w$.]+)\s*\}\}/g
const EVENTS = { onclick: 'click', onchange: 'input', onkeydown: 'keydown' }
const handlers = new WeakMap()

function lookup(path, scope) {
  return path.split('.').reduce((value, key) => (value == null ? undefined : value[key]), scope)
}

function evaluate(text, scope) {
  const whole = /^\s*\{\{\s*([\w$.]+)\s*\}\}\s*$/.exec(text)
  if (whole) return lookup(whole[1], scope)
  return text.replace(HOLE, (_, path) => lookup(path, scope) ?? '')
}

function appendChildren(parent, nodes, scope) {
  for (const node of nodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.data.replace(HOLE, (_, path) => lookup(path, scope) ?? '')
      parent.append(text)
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      appendElement(parent, node, scope)
    }
  }
}

function appendElement(parent, node, scope) {
  const tag = node.localName
  if (tag === 'x-if') {
    if (evaluate(node.getAttribute('value'), scope)) appendChildren(parent, node.childNodes, scope)
    return
  }
  if (tag === 'x-for') {
    const name = node.getAttribute('as')
    for (const item of evaluate(node.getAttribute('list'), scope) ?? []) {
      appendChildren(parent, node.childNodes, { ...scope, [name]: item })
    }
    return
  }
  const element = document.createElementNS(node.namespaceURI, tag)
  const listeners = {}
  for (const { name, value } of node.attributes) {
    const result = evaluate(value, scope)
    if (EVENTS[name]) listeners[EVENTS[name]] = result
    else if (name.startsWith('aria-')) element.setAttribute(name, String(result))
    else if (result === true) element.setAttribute(name, '')
    else if (result !== false && result != null) element.setAttribute(name, result)
  }
  handlers.set(element, listeners)
  appendChildren(element, node.childNodes, scope)
  parent.append(element)
}

// Keeps the existing elements, so focus, the caret and the scroll position survive an update.
function morphChildren(target, source) {
  const nextNodes = [...source.childNodes]
  nextNodes.forEach((next, index) => {
    const current = target.childNodes[index]
    if (!current) target.append(adopt(next))
    else if (current.nodeType !== next.nodeType || current.nodeName !== next.nodeName) current.replaceWith(adopt(next))
    else if (current.nodeType === Node.TEXT_NODE) {
      if (current.data !== next.data) current.data = next.data
    } else {
      morphElement(current, next)
    }
  })
  while (target.childNodes.length > nextNodes.length) target.lastChild.remove()
}

function morphElement(current, next) {
  for (const { name } of [...current.attributes]) if (!next.hasAttribute(name)) current.removeAttribute(name)
  for (const { name, value } of next.attributes) {
    if (current.getAttribute(name) !== value) current.setAttribute(name, value)
  }
  Object.assign(handlers.get(current), handlers.get(next))
  syncField(current)
  morphChildren(current, next)
}

function adopt(node) {
  for (const element of node.nodeType === Node.ELEMENT_NODE ? [node, ...node.querySelectorAll('*')] : []) {
    for (const type of Object.keys(handlers.get(element))) {
      element.addEventListener(type, (event) => handlers.get(element)[type]?.(event))
    }
    syncField(element)
    if (element.hasAttribute('autofocus')) requestAnimationFrame(() => element.focus())
  }
  return node
}

// An attribute only sets the first value of a field; the current one is a property.
function syncField(element) {
  if (element.type === 'checkbox') element.checked = element.hasAttribute('checked')
  else if ('value' in element && element.hasAttribute('value') && element.value !== element.getAttribute('value')) {
    element.value = element.getAttribute('value')
  }
}

function openScreen(mount, source) {
  const parts = new DOMParser().parseFromString(source, 'text/html')
  const ScreenClass = new Function('Screen', `${parts.querySelector('script').textContent}\nreturn Component`)(Screen)
  mount.replaceChildren()
  const screen = new ScreenClass(mount, parts.querySelector('template').content)
  screen.update()
}
