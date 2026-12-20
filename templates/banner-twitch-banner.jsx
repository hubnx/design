<Frame name="Twitch banner" w={1200} h={480} flex="col" px={48} py={36} gap={24} bg="#100D1E" justify="center">
  <Frame name="Broadcast ⇄" w="fill" h="fill" flex="row" gap={36} items="center">
    <Frame name="Channel" w="fill" h="fill" flex="col" gap={14} justify="center">
      <Frame name="Live badge?" w="hug" h="hug" flex="row" items="center" gap={10} px={18} py={8} rounded={999} bg="#FF5C8A">
        <Ellipse name="Signal dot" w={10} h={10} bg="#100D1E" />
        <Text name="Live label" size={18} font="Titillium Web" weight={900} letterSpacing="8%" color="#100D1E">LIVE 4 NIGHTS A WEEK</Text>
      </Frame>
      <Text name="Channel name" w="fill" size={76} font="Space Grotesk" weight={700} lineHeight="96%" color="#F8FAFC">KAIRO PLAYS</Text>
      <Text name="Games" w="fill" size={24} font="Titillium Web" weight={600} lineHeight="130%" color="#5CE1E6">Indie roguelikes · Co-op runs · Speedrun PBs</Text>
    </Frame>
    <Frame name="Schedule card" w="fill" h="fill" flex="col" gap={14} justify="center" p={28} rounded={20} bg="#1D1836">
      <Text name="Schedule heading" w="fill" size={18} font="Titillium Web" weight={900} letterSpacing="8%" color="#5CE1E6">STREAM SCHEDULE · EST</Text>
      <Text name="Stream times" w="fill" size={28} font="Space Grotesk" weight={700} lineHeight="135%" color="#F8FAFC">Tue · Thu · Fri · 8 pm{"\n"}Sunday · 2 pm</Text>
      <Rectangle name="Channel art photo?" w="fill" h="fill" rounded={12} fills={[linearGradient([['#5CE1E6', 0], ['#6C4BF4', 0.55], ['#FF5C8A', 1]], { transform: [[0.5, 0.5, 0], [-0.5, 0.5, 0.5]] })]} />
    </Frame>
  </Frame>
</Frame>
