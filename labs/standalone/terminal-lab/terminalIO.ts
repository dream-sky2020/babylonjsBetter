type OutputKind = 'input' | 'output' | 'error'
export type ComponentKind = 'text' | 'meter'

interface ComponentControls {
  add(id: string, kind: ComponentKind, value: string): void
  set(id: string, value: string): void
  remove(id: string): void
}

interface TerminalOutput {
  write(text: string, kind: OutputKind): void
  clear(): void
}

interface Command {
  name: string
  description: string
  run(args: string): void | Promise<void>
}

export function createTerminal(output: TerminalOutput, components: ComponentControls) {
  const commands: Command[] = [
    {
      name: 'help',
      description: '列出可用命令',
      run: () => output.write(commands.map(({ name, description }) => `${name.padEnd(12)}${description}`).join('\n'), 'output'),
    },
    {
      name: 'echo',
      description: '回显文本，例如 echo 你好',
      run: args => output.write(args, 'output'),
    },
    {
      name: 'date',
      description: '显示当前时间',
      run: () => output.write(new Date().toLocaleString('zh-CN'), 'output'),
    },
    {
      name: 'clear',
      description: '清空终端输出',
      run: () => output.clear(),
    },
    {
      name: 'add',
      description: '添加组件，例如 add title text 你好 或 add hp meter 75',
      run(args) {
        const match = /^(\S+)\s+(text|meter)\s+(.+)$/.exec(args)
        const id = match?.[1]
        const kind = match?.[2]
        const value = match?.[3]
        if (!id || (kind !== 'text' && kind !== 'meter') || !value) {
          throw new Error('用法：add <ID> <text|meter> <内容>')
        }
        components.add(id, kind, value)
        output.write(`已添加 ${id}`, 'output')
      },
    },
    {
      name: 'set',
      description: '修改组件内容，例如 set title 新标题 或 set hp 40',
      run(args) {
        const match = /^(\S+)\s+(.+)$/.exec(args)
        if (!match) throw new Error('用法：set <ID> <内容>')
        components.set(match[1], match[2])
        output.write(`已修改 ${match[1]}`, 'output')
      },
    },
    {
      name: 'remove',
      description: '删除组件，例如 remove title',
      run(id) {
        if (!/^\S+$/.test(id)) throw new Error('用法：remove <ID>')
        components.remove(id)
        output.write(`已删除 ${id}`, 'output')
      },
    },
  ]

  return {
    async submit(line: string): Promise<void> {
      const input = line.trim()
      if (!input) return

      output.write(`LAB > ${input}`, 'input')
      const [name] = input.split(/\s+/, 1)
      const command = commands.find(entry => entry.name === name.toLowerCase())
      if (!command) {
        output.write(`未知命令：${name}。输入 help 查看可用命令。`, 'error')
        return
      }

      try {
        await command.run(input.slice(name.length).trimStart())
      } catch (error) {
        output.write(error instanceof Error ? error.message : String(error), 'error')
      }
    },
  }
}
