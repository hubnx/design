<Frame name="Art opening invitation" w={480} h={672} flex="col" bg="#E3FB60">
  <Frame name="Exhibition ⇄" w="fill" h="fill" flex="col">
    <Frame name="Work ⇄" w="fill" h="fill" flex="col">
      <Frame name="Show" w="fill" h="hug" flex="col" px={22} py={20} gap={6} justify="center">
        <Text name="Event" w="fill" font="Inter" size={16} weight={700} letterSpacing="14%" color="#131613">ART OPENING</Text>
        <Text name="Title" w="fill" font="Space Grotesk" weight={700} size={94} lineHeight="106%" letterSpacing="-3%" color="#131613">Low Tide</Text>
        <Text name="Artist" w="fill" font="Space Grotesk" size={26} weight={500} color="#131613">New prints by Inez Wu</Text>
      </Frame>
      <Frame name="Print" w="fill" h="fill" flex="row">
        <Rectangle name="Artwork photo?" w="fill" h="fill" fills={[linearGradient([['#1A41AD', 0], ['#6BA2E0', 0.54], ['#BCF5DF', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
        <Frame name="Tide decoration?" w="hug" h="fill" flex="col" justify="center" bg="#131613" px={14}>
          <Vector name="Ripples" w={82} h={132} bg="#E3FB60" d="M0 0Q41 49 82 0V22Q41 71 0 22Z M0 42Q41 91 82 42V64Q41 113 0 64Z M0 84Q41 133 82 84V106Q41 155 0 106Z" />
        </Frame>
      </Frame>
    </Frame>
    <Frame name="Opening night" w="fill" h="hug" flex="row" items="center" p={22} gap={12}>
      <Frame name="Hours" w="fill" h="hug" flex="col" gap={5}>
        <Text name="Date" w="fill" font="Space Grotesk" weight={700} size={22} color="#131613">Fri, March 5</Text>
        <Text name="Time" w="fill" font="Inter" size={16} color="#131613">6 to 9 pm</Text>
      </Frame>
      <Frame name="Gallery" w="fill" h="hug" flex="col" gap={5}>
        <Text name="Venue" w="fill" font="Space Grotesk" weight={700} size={22} color="#131613">Pier Gallery</Text>
        <Text name="Address" w="fill" font="Inter" size={16} color="#131613">8 Quill St, Portland</Text>
      </Frame>
    </Frame>
  </Frame>
  <Frame name="Door" w="fill" h="hug" flex="col" px={22} py={14} bg="#131613">
    <Text name="Admission" w="fill" font="Inter" weight={600} size={16} color="#E3FB60">Free entry · Walk right in</Text>
  </Frame>
</Frame>
