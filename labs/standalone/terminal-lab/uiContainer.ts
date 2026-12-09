import type { ComponentKind } from './terminalIO'

function createComponent(id: string, kind: ComponentKind) {
  const element = document.createElement('div')
  element.className = 'preview-component'
  element.dataset.componentId = id

  const label = document.createElement('span')
  label.className = 'component-id'
  label.textContent = id
  element.append(label)

  if (kind === 'text') {
    const text = document.createElement('p')
    element.append(text)
    return { element, set(value: string) { text.textContent = value } }
  }

  const meter = document.createElement('progress')
  meter.max = 100
  meter.setAttribute('aria-label', id)
  const readout = document.createElement('span')
  element.append(meter, readout)
  return {
    element,
    set(value: string) {
      const number = Number(value)
      if (!Number.isFinite(number) || number < 0 || number > 100) {
        throw new Error('进度条的值必须在 0 到 100 之间。')
      }
      meter.value = number
      readout.textContent = `${number}%`
    },
  }
}

export function createUiContainer(container: HTMLElement, empty: HTMLElement) {
  const components = new Map<string, ReturnType<typeof createComponent>>()

  function getComponent(id: string) {
    const component = components.get(id)
    if (!component) throw new Error(`找不到组件：${id}`)
    return component
  }

  return {
    add(id: string, kind: ComponentKind, value: string) {
      if (components.has(id)) throw new Error(`组件已存在：${id}`)
      const component = createComponent(id, kind)
      component.set(value)
      components.set(id, component)
      container.append(component.element)
      empty.hidden = true
    },
    set(id: string, value: string) {
      getComponent(id).set(value)
    },
    remove(id: string) {
      getComponent(id).element.remove()
      components.delete(id)
      empty.hidden = components.size > 0
    },
  }
}
