<Frame name="Charity run poster" w={1056} h={1632} flex="col" bg="#FF744D">
  <Frame name="Race ⇄" w="fill" h="fill" flex="col">
    <Frame name="Race bib" w="fill" h="fill" flex="row" items="center" gap={32} p={52} bg="#251831">
      <Text name="Course" size={346} lineHeight="100%" font="Bebas Neue" color="#FF8057">5K</Text>
      <Rectangle name="Runner photo?" w="fill" h="fill" rounded={32} bg={linearGradient([['#FFBEA0', 0], ['#FF744D', 0.44], ['#AF4380', 1]], { transform: [[0.8, 0.6, 0], [-0.6, 0.8, 0.4]] })} />
    </Frame>
    <Frame name="Race details" w="fill" h="hug" flex="col" justify="center" px={52} py={40} gap={22}>
      <Frame name="Track lanes?" w="fill" h="hug" flex="col" gap={9}>
        <Rectangle name="Outer lane" w="fill" h={8} bg="#251831" />
        <Rectangle name="Middle lane" w="fill" h={8} bg="#251831" />
        <Rectangle name="Inner lane" w="fill" h={8} bg="#251831" />
      </Frame>
      <Text name="Race name" w="fill" size={174} lineHeight="100%" font="Bebas Neue" color="#251831">Run for Meals</Text>
      <Text name="Beneficiary" w="fill" size={34} font="DM Sans" weight={600} color="#251831">Every entry funds lunches at Oak Street Pantry.</Text>
      <Frame name="Start" w="fill" h="hug" flex="col" gap={6}>
        <Text name="Start time" w="fill" size={44} font="DM Sans" weight={800} color="#251831">Sun, May 16, 2027 · 9 am</Text>
        <Text name="Start line" w="fill" size={32} font="DM Sans" weight={500} color="#251831">Lake Park · North Gate, Milwaukee</Text>
      </Frame>
    </Frame>
    <Frame name="Registration" w="fill" h="hug" flex="col" gap={4} justify="center" px={52} py={32} bg="#FFDFEF">
      <Text name="Fee" w="fill" size={82} font="Bebas Neue" color="#251831">$25 entry</Text>
      <Text name="Sign up" w="fill" size={38} font="DM Sans" weight={700} color="#251831">Sign up at oakstpantry.org/run</Text>
    </Frame>
  </Frame>
</Frame>
