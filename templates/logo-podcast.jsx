<Frame name="Podcast logo" w={1000} h={1000} flex="col" p={64} gap={28} bg="#0C3540" items="center" justify="center">
  <Frame name="Show lockup ⇄" w="fill" h="fill" flex="col" gap={32} items="center" justify="center">
    <Frame name="Mic badge" w={220} h={220} flex="col" items="center" justify="center" rounded={52} fills={[linearGradient([['#FF9E6D', 0], ['#E05A47', 0.55], ['#9E2A4B', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.5]] })]}>
      <Vector name="Microphone mark" w={136} h={124} bg="#FFFDFB" d="M53 26 A15 15 0 0 1 83 26 V53 A15 15 0 0 1 53 53 Z M40 49 H47 V53 A21 21 0 0 0 89 53 V49 H96 V53 A28 28 0 0 1 72 80.7 V104 H88 V111 H48 V104 H64 V80.7 A28 28 0 0 1 40 53 Z M24 26 A4 4 0 0 1 32 26 V64 A4 4 0 0 1 24 64 Z M10 36 A4 4 0 0 1 18 36 V54 A4 4 0 0 1 10 54 Z M104 26 A4 4 0 0 1 112 26 V64 A4 4 0 0 1 104 64 Z M118 36 A4 4 0 0 1 126 36 V54 A4 4 0 0 1 118 54 Z" />
    </Frame>
    <Frame name="Show title" w="fill" h="hug" flex="col" gap={14} items="center" justify="center">
      <Text name="Show name" w="fill" textAlign="center" size={84} font="Poppins" weight={800} lineHeight="98%" letterSpacing="-2%" color="#F5FAF8">Signal &amp; Craft</Text>
      <Frame name="Podcast pill" w="hug" h="hug" flex="row" gap={10} items="center" px={24} py={8} rounded={999} bg="#164B59">
        <Ellipse name="On-air dot" w={12} h={12} bg="#FF8360" />
        <Text name="Show format" size={22} font="DM Sans" weight={700} letterSpacing="12%" color="#99E2D8">WEEKLY PODCAST</Text>
      </Frame>
      <Text name="Show tagline?" w="fill" textAlign="center" size={24} font="DM Sans" weight={500} color="#D2EBE7">Conversations with independent builders</Text>
    </Frame>
  </Frame>
  <Frame name="Soundwave decoration?" w="hug" h="hug" flex="row" gap={10} items="center">
    <Rectangle name="Bar 1" w={10} h={18} rounded={999} bg="#99E2D8" />
    <Rectangle name="Bar 2" w={10} h={34} rounded={999} bg="#FF8360" />
    <Rectangle name="Bar 3" w={10} h={52} rounded={999} bg="#99E2D8" />
    <Rectangle name="Bar 4" w={10} h={28} rounded={999} bg="#FF8360" />
    <Rectangle name="Bar 5" w={10} h={58} rounded={999} bg="#99E2D8" />
    <Rectangle name="Bar 6" w={10} h={36} rounded={999} bg="#FF8360" />
    <Rectangle name="Bar 7" w={10} h={20} rounded={999} bg="#99E2D8" />
  </Frame>
</Frame>
