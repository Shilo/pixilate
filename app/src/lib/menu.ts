// Rows for Menu.svelte. `icon` names a symbol in icons.svg; `lang` marks a label written in another language.
interface Row { label: string; icon?: string; value?: string; lang?: string; class?: string }

/** Runs and closes the menu. A defined `checked` makes it one of a set of choices. */
export interface Action extends Row { run: () => unknown; checked?: boolean; disabled?: boolean }
/** Opens a list of its own: beside the menu, or in its place when there is no room or no mouse. */
export interface Submenu extends Row { items: MenuItem[] }
/** Opens in a new tab. */
export interface Link extends Row { href: string }

export type MenuItem = Action | Submenu | Link | 'sep'
