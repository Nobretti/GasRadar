import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

/** "Cheapest" marker: a piggy bank (saving money). Screen readers still hear "Mais barato". */
export function CheapestIcon({ size = 18, color }: { size?: number; color: string }) {
  return (
    <MaterialCommunityIcons
      name="piggy-bank"
      size={size}
      color={color}
      accessible
      accessibilityRole="image"
      accessibilityLabel="Mais barato"
    />
  );
}

/** "Go" (directions): a rounded navigation arrow. The button around it carries the accessibility label. */
export function GoIcon({ size = 24, color }: { size?: number; color: string }) {
  return <MaterialCommunityIcons name="navigation-variant" size={size} color={color} />;
}
