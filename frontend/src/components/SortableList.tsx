import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ActionIcon, Card, Group, Stack } from '@mantine/core'
import type { ReactNode } from 'react'

interface Props<Item> {
  items: Item[]
  id: (item: Item) => string | number
  /** Names the item on its drag handle and to screen readers */
  name: (item: Item, index: number) => string
  onReorder: (items: Item[]) => void
  children: (item: Item, index: number) => ReactNode
}

function Row({ id, name, children }: { id: string | number; name: string; children: ReactNode }) {
  // Taken apart here: the lint rule for refs reads the whole object as one
  const {
    setNodeRef,
    setActivatorNodeRef,
    attributes,
    listeners,
    transform,
    transition,
    isDragging,
  } = useSortable({ id })
  return (
    <Card
      ref={setNodeRef}
      component="li"
      withBorder
      padding="sm"
      style={{
        listStyle: 'none',
        transform: CSS.Translate.toString(transform),
        transition: transition,
        // The row being dragged passes over the others
        position: 'relative',
        zIndex: isDragging ? 1 : undefined,
      }}
    >
      <Group wrap="nowrap">
        {/* Only the handle drags, so that text in the row can still be selected */}
        <ActionIcon
          ref={setActivatorNodeRef}
          variant="subtle"
          color="gray"
          size="lg"
          aria-label={`Move ${name}`}
          style={{ cursor: isDragging ? 'grabbing' : 'grab', touchAction: 'none' }}
          {...attributes}
          {...listeners}
        >
          <span aria-hidden="true">⠿</span>
        </ActionIcon>
        {children}
      </Group>
    </Card>
  )
}

/** A list the owner reorders by dragging, or with the keyboard: Space, arrows, then Space. */
export function SortableList<Item>({ items, id, name, onReorder, children }: Props<Item>) {
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const position = (key: string | number) => items.findIndex((item) => id(item) === key)
  // What screen readers hear, using names and places rather than identifiers
  const named = (key: string | number) => {
    const item = items[position(key)]
    return item ? name(item, position(key)) : 'The item'
  }
  const place = (key: string | number) => `position ${position(key) + 1} of ${items.length}`

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      accessibility={{
        announcements: {
          onDragStart: ({ active }) => `Picked up ${named(active.id)}, ${place(active.id)}.`,
          onDragOver: ({ active, over }) =>
            over ? `${named(active.id)} is at ${place(over.id)}.` : undefined,
          onDragEnd: ({ active, over }) =>
            over
              ? `${named(active.id)} was dropped at ${place(over.id)}.`
              : `${named(active.id)} was dropped.`,
          onDragCancel: ({ active }) => `${named(active.id)} was not moved.`,
        },
      }}
      onDragEnd={({ active, over }) => {
        if (!over || over.id === active.id) return
        onReorder(arrayMove(items, position(active.id), position(over.id)))
      }}
    >
      <SortableContext items={items.map(id)} strategy={verticalListSortingStrategy}>
        <Stack component="ol" p={0} m={0} gap="xs">
          {items.map((item, index) => (
            <Row key={id(item)} id={id(item)} name={name(item, index)}>
              {children(item, index)}
            </Row>
          ))}
        </Stack>
      </SortableContext>
    </DndContext>
  )
}
