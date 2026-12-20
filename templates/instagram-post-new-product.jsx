<Frame name="New product" w={1080} h={1080} flex="col" p={56} gap={32} bg="#FFF1DC">
  <Frame name="Launch" w="fill" h="hug" flex="row" items="center" gap={20}>
    <Text name="Roaster" w="fill" size={36} font="Playfair Display" weight={700} color="#49251D">Ember Coffee</Text>
    <Frame name="Release" w="hug" h="hug" flex="row" px={28} py={12} rounded={999} bg="#A03620">
      <Text name="New roast" size={26} font="DM Sans" weight={700} letterSpacing="8%" color="#FFF1DC">NEW ROAST</Text>
    </Frame>
  </Frame>
  <Frame name="Roast ⇄" w="fill" h="fill" flex="col" gap={32}>
    <Rectangle name="Coffee bag photo" w="fill" h="fill" roundedTL={240} roundedTR={240} roundedBL={24} roundedBR={24} fills={[radialGradient([['#FFE4A6', 0], ['#F8B77C', 0.65], ['#E98A63', 1]])]} />
    <Frame name="Coffee" w="fill" h="hug" flex="col" gap={18} justify="center">
      <Frame name="Name and price" w="fill" h="hug" flex="row" items="baseline" gap={20}>
        <Text name="Name" w="fill" size={108} font="Playfair Display" weight={600} lineHeight="115%" letterSpacing="-3%" color="#49251D">Santa Rosa</Text>
        <Text name="Price" size={38} font="DM Sans" weight={700} color="#A03620">$18 / 12 oz</Text>
      </Frame>
      <Text name="Tasting notes?" w="fill" size={36} font="DM Sans" weight={500} color="#68382C">A light roast with notes of peach and honey.</Text>
    </Frame>
  </Frame>
</Frame>
