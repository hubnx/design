<Frame name="Blog header" w={1200} h={630} flex="col" px={48} py={36} gap={24} bg="#EAF2FC">
  <Rectangle name="Sound of Mull photo?" w="fill" h="fill"
    fills={[linearGradient([['#7AA4C9', 0], ['#C8DDE7', 0.42], ['#FFE1BE', 0.57], ['#789AB5', 0.72], ['#294C79', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
  <Frame name="Masthead" w="fill" h="hug" flex="row" items="center" gap={20}>
    <Text name="Blog name" font="DM Sans" weight={800} size={24} letterSpacing="12%" color="#173D88">LOW WATER</Text>
    <Rectangle name="Rule?" w="fill" h={3} bg="#173D88" />
  </Frame>
  <Frame name="Article" w="fill" h="hug" flex="col" gap={12}>
    <Text name="Article title" w="fill" font="Lora" weight={600} size={78} lineHeight="112%" letterSpacing="-2%" color="#11294F">Winter ferry to Mull</Text>
    <Text name="Byline" w="fill" font="DM Sans" weight={500} size={26} color="#173D88">By Isla Kerr  /  12 December 2027</Text>
  </Frame>
</Frame>
