<Frame name="Car review" w={1280} h={720} flex="col" p={36} gap={24} bg="#101317">
  <Rectangle name="Road test photo?" w="fill" h="fill" fills={[linearGradient([['#798F9F', 0], ['#D6E4EB', 0.56], ['#ABBCC5', 0.66], ['#556574', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
  <Frame name="Road test" w="fill" h="hug" flex="row" items="center" gap={28}>
    <Frame name="Model details" w="fill" h="hug" flex="col" gap={4}>
      <Frame name="Test route" w="fill" h="hug" flex="row" items="center" gap={16}>
        <Vector name="Speed stripes decoration?" w={72} h={26} d="M0 26L14 0H30L16 26Z M22 26L36 0H52L38 26Z M44 26L58 0H72L58 26Z" bg="#FF493C" />
        <Text name="Location" w="fill" font="Titillium Web" size={30} weight={700} letterSpacing="8%" color="#C8D5E1">ROAD TEST IN BIG SUR</Text>
      </Frame>
      <Text name="Year and model" w="fill" font="Bebas Neue" size={128} lineHeight="105%" color="#FFFFFF">2021 Mazda MX-5</Text>
    </Frame>
    <Frame name="Verdict" w="hug" h="hug" flex="col" px={24} py={12} justify="center" items="center" bg="#D42020">
      <Text name="Question" font="Titillium Web" size={36} weight={700} lineHeight="110%" color="#FFFFFF">WORTH</Text>
      <Text name="Price" font="Titillium Web" size={54} weight={700} lineHeight="115%" color="#FFFFFF">$19,500?</Text>
    </Frame>
  </Frame>
</Frame>
