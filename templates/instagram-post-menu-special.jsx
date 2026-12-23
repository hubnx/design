<Frame name="Menu special" w={1080} h={1080} flex="col" p={48} gap={30} bg="#FFF4BD">
  <Frame name="Lunch ⇄" w="fill" h="fill" flex="col" gap={30}>
    <Rectangle name="Dish photo?" w="fill" h="fill" rounded={32} fills={[radialGradient([['#FFE9AC', 0], ['#F8BB81', 0.55], ['#E48E6A', 1]])]} />
    <Frame name="Menu" w="fill" h="hug" flex="col" items="center" justify="center" gap={16}>
      <Text name="Kicker?" w="fill" textAlign="center" size={56} font="Caveat" weight={700} color="#A03115">Lunch special</Text>
      <Text name="Dish" w="fill" textAlign="center" size={112} font="Playfair Display" weight={800} lineHeight="115%" letterSpacing="-4%" color="#752010">Crab linguine</Text>
      <Text name="Ingredients" w="fill" textAlign="center" size={38} font="Playfair Display" weight={500} italic={true} color="#752010">With chilli, parsley and preserved lemon</Text>
      <Frame name="Price line" w="fill" h="hug" flex="row" justify="center" items="center" gap={30}>
        <Rectangle name="Left rule?" w="fill" h={3} bg="#A03115" />
        <Text name="Price" size={74} font="Caveat" weight={700} color="#A03115">£16</Text>
        <Rectangle name="Right rule?" w="fill" h={3} bg="#A03115" />
      </Frame>
    </Frame>
  </Frame>
  <Frame name="Dining room" w="fill" h="hug" flex="col" gap={6} px={24} py={22} bg="#752010">
    <Text name="Restaurant and address" w="fill" textAlign="center" size={36} font="Playfair Display" weight={700} color="#FFF4BD">Rosa’s · 12 Gull Street, Falmouth</Text>
    <Text name="Service" w="fill" textAlign="center" size={30} font="Playfair Display" weight={500} color="#FFF4BD">Friday 15 January · Noon to 3 pm · Walk in</Text>
  </Frame>
</Frame>
