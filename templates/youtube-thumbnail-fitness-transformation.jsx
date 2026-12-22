<Frame name="Fitness transformation" w={1280} h={720} flex="col" p={32} gap={24} bg="#151719">
  <Frame name="Training log ⇄" w="fill" h="fill" flex="row" gap={16}>
    <Frame name="First session" w="fill" h="fill" flex="col" gap={16}>
      <Text name="Start" w="fill" textAlign="center" font="Montserrat" weight={800} size={38} letterSpacing="8%" color="#E0E5E8">WEEK 01</Text>
      <Rectangle name="Main photo?" w="fill" h="fill" fills={[linearGradient([['#D4DADD', 0], ['#657685', 1]], { transform: [[0.5, 0.5, 0], [-0.5, 0.5, 0.5]] })]} />
    </Frame>
    <Frame name="Personal best" w="fill" h="fill" flex="col" gap={8} justify="center" items="center" bg="#FF682A">
      <Frame name="Reps" w="hug" h="hug" flex="row" gap={16} items="center">
        <Text name="First count" font="Bebas Neue" size={174} lineHeight="100%" color="#151719">0</Text>
        <Vector name="Progress" w={74} h={64} d="M0 23H40L29 12L41 0L74 32L41 64L29 52L40 41H0Z" bg="#151719" />
        <Text name="Best count" font="Bebas Neue" size={174} lineHeight="100%" color="#151719">10</Text>
      </Frame>
      <Text name="Exercise" w="fill" textAlign="center" font="Bebas Neue" size={110} lineHeight="100%" color="#151719">PULL-UPS</Text>
    </Frame>
    <Frame name="Last session" w="fill" h="fill" flex="col" gap={16}>
      <Text name="Finish" w="fill" textAlign="center" font="Montserrat" weight={800} size={38} letterSpacing="8%" color="#FF8954">WEEK 12</Text>
      <Rectangle name="Second photo?" w="fill" h="fill" fills={[linearGradient([['#FFE4B7', 0], ['#F28C56', 1]], { transform: [[0.5, 0.5, 0], [-0.5, 0.5, 0.5]] })]} />
    </Frame>
  </Frame>
  <Frame name="Training track decoration?" w="fill" h="hug" flex="row" gap={8}>
    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(week => <Rectangle name="Week" w="fill" h={10} bg={week === 12 ? '#FF682A' : '#555D62'} />)}
  </Frame>
</Frame>
