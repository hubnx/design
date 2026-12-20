<Frame name="Housewarming invitation" w={480} h={672} flex="col" bg="#FFF3DD">
  <Frame name="Invitation ⇄" w="fill" h="fill" flex="col">
    <Frame name="Front door" w="fill" h="fill" flex="row" px={36} pt={32} gap={24} items="center" bg="#A23D26">
      <Rectangle name="New home photo?" w="fill" h="fill" roundedTL={160} roundedTR={160} fills={[linearGradient([['#FBE7BB', 0], ['#F7B885', 0.55], ['#DD8361', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
      <Vector name="Key decoration?" w={72} h={156} bg="#FFF3DD" fillRule="evenodd" d="M27 71A36 36 0 1 1 45 71V116H66V130H55V141H66V156H27Z M36 15A15 15 0 1 0 36 45A15 15 0 1 0 36 15Z" />
    </Frame>
    <Frame name="Welcome" w="fill" h="hug" flex="col" px={32} py={30} gap={15} justify="center">
      <Frame name="Hosts and occasion" w="fill" h="hug" flex="col" gap={2}>
        <Text name="Hosts" w="fill" font="Caveat" size={34} weight={700} color="#A23D26">June and Ollie’s</Text>
        <Text name="Event" w="fill" font="Space Grotesk" size={44} lineHeight="108%" weight={700} color="#38201B">Housewarming</Text>
      </Frame>
      <Frame name="Open house" w="fill" h="hug" flex="col" gap={5}>
        <Text name="Date and time" w="fill" font="Space Grotesk" size={21} weight={700} color="#A23D26">Saturday, March 13 · 3–7 pm</Text>
        <Text name="Address" w="fill" font="Space Grotesk" size={18} weight={500} color="#38201B">86 Fern Street, Apt 2, Portland</Text>
        <Text name="Tagline?" w="fill" font="Space Grotesk" size={16} color="#774335">Come for a slice of pie and a tour of the place.</Text>
      </Frame>
      <Rectangle name="Divider?" w="fill" h={2} bg="#A23D26" />
      <Text name="RSVP" w="fill" font="Space Grotesk" size={16} weight={700} color="#38201B">Text June by March 8 · (503) 555-0146</Text>
    </Frame>
  </Frame>
</Frame>
