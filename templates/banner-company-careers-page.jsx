<Frame name="Company careers page" w={1440} h={480} flex="row" bg="#FFCA43">
  <Frame name="Vacancy ⇄" w="fill" h="fill" flex="row">
    <Rectangle name="Technician photo?" w="fill" h="fill"
      fills={[linearGradient([['#C1DAD1', 0], ['#79AAA6', 0.48], ['#336968', 1]], { transform: [[0.5, 0.5, 0], [-0.5, 0.5, 0.5]] })]} />
    <Frame name="Opening" w="fill" h="fill" flex="col" justify="center" px={48} py={28} gap={24}>
      <Text name="Company" w="fill" font="Inter" weight={800} size={22} letterSpacing="12%" color="#133532">RIVET TRANSIT</Text>
      <Frame name="Role" w="fill" h="hug" flex="col" gap={10}>
        <Text name="Job title" w="fill" font="Montserrat" weight={800} size={62} lineHeight="108%" letterSpacing="-3%" color="#102826">Tram mechanic</Text>
        <Text name="Location and pay" w="fill" font="Inter" size={24} weight={600} color="#133532">Manchester · Full time · £38,000 a year</Text>
        <Text name="Tagline?" w="fill" font="Inter" size={22} color="#133532">Get the city moving before the first cup of tea.</Text>
      </Frame>
      <Frame name="Application" w="hug" h="hug" flex="row" px={24} py={16} bg="#102826">
        <Text name="Apply" font="Inter" size={22} weight={700} color="#FFFFFF">Apply at rivettransit.example/jobs</Text>
      </Frame>
    </Frame>
  </Frame>
</Frame>
