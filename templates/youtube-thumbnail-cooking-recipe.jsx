<Frame name="Cooking recipe ⇄" w={1280} h={720} flex="row" p={48} gap={32} bg="#FFF5DC">
  <Ellipse name="Gnocchi photo?" w="fill" h="fill" stroke="#B92D1F" strokeAlign="inside" strokeWidth={10} fills={[radialGradient([['#FFE3A2', 0], ['#FAAF68', 0.62], ['#EB7855', 1]])]} />
  <Frame name="Recipe" w="fill" h="fill" flex="col" items="center" justify="center" gap={28}>
    <Frame name="Checked decoration?" w="hug" h="hug" flex="row" gap={0}>
      {[0, 1, 2, 3, 4, 5, 6].map(i => <Rectangle name="Check" w={36} h={36} bg={i % 2 ? '#F5AB93' : '#B92D1F'} />)}
    </Frame>
    <Text name="Dish" w="fill" textAlign="center" font="Playfair Display" size={132} weight={900} letterSpacing="-2%" lineHeight="104%" color="#B92D1F">Sausage gnocchi</Text>
    <Text name="Method and time" w="fill" textAlign="center" font="Caveat" size={58} weight={700} color="#22603F">One pan, 20 minutes</Text>
  </Frame>
</Frame>
