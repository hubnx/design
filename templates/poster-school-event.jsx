<Frame name="School event poster" w={1056} h={1632} flex="col" p={68} gap={36} bg="#FAF6EE">
  <Frame name="Top bar" w="fill" h="hug" flex="row" justify="between" items="center" gap={20}>
    <Text name="School?" size={44} font="Caveat" weight={700} color="#9A3412">Maple Ridge Elementary</Text>
    <Frame name="Badge" w="hug" h="hug" px={26} py={12} rounded={999} bg="#14532D">
      <Text name="Badge text" size={22} font="Poppins" weight={700} color="#FAF6EE">FAMILY NIGHT</Text>
    </Frame>
  </Frame>
  <Frame name="Hero ⇄" w="fill" h="fill" flex="row" gap={36} items="center">
    <Rectangle name="Campus photo?" w="fill" h="fill" rounded={28} bg={linearGradient([['#FDE68A', 0], ['#86EFAC', 0.55], ['#34D399', 1]], { transform: [[0.8, 0.6, 0], [-0.6, 0.8, 0.3]] })} />
    <Frame name="Title block" w="fill" h="fill" flex="col" gap={24} justify="center">
      <Text name="Season?" w="fill" size={22} font="Poppins" weight={700} letterSpacing={3} color="#9A3412">ANNUAL PTA EVENT</Text>
      <Text name="Headline" w="fill" size={76} font="Poppins" weight={800} lineHeight="100%" color="#14532D">Autumn Harvest Fair</Text>
      <Text name="Subhead?" w="fill" size={28} font="Inter" weight={500} color="#374151">Games, student art, warm apple cider and live choir music for every grade.</Text>
    </Frame>
  </Frame>
  <Frame name="Highlights ⇄" w="fill" h="hug" flex="row" gap={24}>
    <Frame name="When card" w="fill" h="hug" flex="col" gap={8} p={28} rounded={22} bg="#E4EFE7">
      <Text name="When label" w="fill" size={18} font="Poppins" weight={700} letterSpacing={2} color="#14532D">WHEN</Text>
      <Text name="Date" w="fill" size={28} font="Poppins" weight={700} color="#14532D">Friday, Nov 5</Text>
      <Text name="Time" w="fill" size={22} font="Inter" weight={500} color="#1F2937">5:00 – 8:00 pm</Text>
    </Frame>
    <Frame name="Where card" w="fill" h="hug" flex="col" gap={8} p={28} rounded={22} bg="#FEF3C7">
      <Text name="Where label" w="fill" size={18} font="Poppins" weight={700} letterSpacing={2} color="#78350F">WHERE</Text>
      <Text name="Place" w="fill" size={28} font="Poppins" weight={700} color="#451A03">Main Lawn</Text>
      <Text name="Rain plan?" w="fill" size={22} font="Inter" weight={500} color="#78350F">Gym if it rains</Text>
    </Frame>
    <Frame name="Entry card?" w="fill" h="hug" flex="col" gap={8} p={28} rounded={22} bg="#E4EFE7">
      <Text name="Entry label" w="fill" size={18} font="Poppins" weight={700} letterSpacing={2} color="#14532D">ENTRY</Text>
      <Text name="Price" w="fill" size={28} font="Poppins" weight={700} color="#14532D">Free for all</Text>
      <Text name="Food note?" w="fill" size={22} font="Inter" weight={500} color="#1F2937">Food tickets $1</Text>
    </Frame>
  </Frame>
  <Frame name="Footer" w="fill" h="hug" flex="row" justify="between" items="center" px={32} py={24} rounded={20} bg="#14532D">
    <Text name="Address" size={22} font="Inter" weight={600} color="#FAF6EE">218 Maple Ridge Rd · Parking on Oak Ave</Text>
    <Text name="Welcome?" size={22} font="Inter" weight={600} color="#FAF6EE">Everyone welcome</Text>
  </Frame>
</Frame>
