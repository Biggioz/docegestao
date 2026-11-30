// Shared, factual visibility rules. The server still validates every committed operation.
export function fieldState({ goal, preparation, mode, known = {} }) {
  return {
    address: goal === 'order' && mode === 'delivery',
    recipe: preparation !== 'resale',
    heating: ['baked', 'heated'].includes(preparation),
    next:
      goal === 'recipe'
        ? !known.name
          ? 'name'
          : !known.lines
            ? 'ingredients'
            : !known.yield
              ? 'yield'
              : 'review'
        : goal === 'order'
          ? !known.customer
            ? 'customer'
            : !known.items
              ? 'items'
              : 'conditions'
          : 'review',
  };
}
