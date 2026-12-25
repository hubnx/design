<Frame name="Community forum banner" w={1600} h={400} flex="col" px={48} py={28} gap={22} bg="#EFF5F0">
  <Frame name="Body ⇄" w="fill" h="fill" flex="row" gap={40} items="center">
    <Rectangle name="Garden photo?" w="fill" h="fill" rounded={24} fills={[linearGradient([['#D9F99D', 0], ['#6EE7B7', 0.48], ['#134E4A', 1]], { transform: [[0.5, 0.5, 0], [-0.5, 0.5, 0.5]] })]} />
    <Frame name="Main" w="fill" h="fill" flex="col" gap={12} justify="center">
      <Text name="Forum name" w="fill" size={48} font="Poppins" weight={800} lineHeight="104%" color="#0F2E2B">Southside Seed &amp; Soil Forum</Text>
      <Text name="Next meetup" w="fill" size={22} font="DM Sans" weight={700} lineHeight="135%" color="#7C2D12">Seed swap: Sat, Apr 10 · 10 am · Powderhorn Park</Text>
      <Text name="Tagline?" w="fill" size={18} font="DM Sans" weight={400} lineHeight="142%" color="#274C47">Share cuttings, swap planting calendars and trade zone 4 growing tips with neighbours.</Text>
    </Frame>
  </Frame>
  <Frame name="Forum bar" w="fill" h="hug" flex="row" justify="between" items="center" px={28} py={14} gap={24} rounded={14} bg="#134E4A">
    <Text name="Join info" size={16} font="Inter" weight={700} letterSpacing="5%" color="#D9F99D">FREE TO JOIN · SOUTHSIDESEEDS.EXAMPLE</Text>
    <Text name="Community note?" size={15} font="Inter" weight={500} color="#EFF5F0">3,400 growers · 18 boards</Text>
  </Frame>
</Frame>
