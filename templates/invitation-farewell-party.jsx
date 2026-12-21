<Frame name="Farewell party invitation" w={480} h={672} flex="col" p={24} bg="#EDF3F7">
  <Frame name="Invitation ⇄" w="fill" h="fill" flex="col" gap={16}>
    <Frame name="Postcard frame" w="fill" h="fill" flex="col" p={12} gap={10} rounded={16} bg="#FFFFFF">
      <Rectangle name="Farewell photo?" w="fill" h="fill" rounded={10} fills={[linearGradient([['#FAD2A7', 0], ['#E8997B', 0.5], ['#6D97B8', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
      <Frame name="Postcard caption" w="fill" h="hug" flex="row" justify="between" items="center" gap={8}>
        <Text name="Honoree" size={32} font="Caveat" weight={700} color="#B03A24">Bon Voyage, Marco!</Text>
        <Vector name="Plane decoration?" w={30} h={24} bg="#163A5F" d="M0 11L30 0L21 24L13 15L0 11Z M14 14L24 5L11 12Z" />
      </Frame>
    </Frame>
    <Frame name="Send-off details" w="fill" h="hug" flex="col" gap={14} justify="center">
      <Frame name="Message" w="fill" h="hug" flex="col" gap={6}>
        <Text name="Event" w="fill" size={28} font="Space Grotesk" weight={700} lineHeight="108%" color="#163A5F">Farewell Happy Hour</Text>
        <Text name="Tagline?" w="fill" size={13} font="Inter" weight={400} lineHeight="140%" color="#354D66">Five great years on the product team before the big move to Lisbon.</Text>
      </Frame>
      <Frame name="Event card" w="fill" h="hug" flex="col" p={16} gap={10} rounded={16} bg="#163A5F">
        <Frame name="When and where" w="fill" h="hug" flex="row" justify="between" items="center" gap={12}>
          <Frame name="Schedule" w="fill" h="hug" flex="col" gap={2}>
            <Text name="Date" w="fill" size={15} font="Space Grotesk" weight={700} color="#FFFFFF">Thursday, July 16</Text>
            <Text name="Time" w="fill" size={13} font="Inter" weight={500} color="#F8C9A0">5:30 – 8:30 pm</Text>
          </Frame>
          <Frame name="Location" w="fill" h="hug" flex="col" gap={2} items="end">
            <Text name="Venue" w="fill" textAlign="right" size={14} font="Space Grotesk" weight={700} color="#FFFFFF">Harbor Taproom Patio</Text>
            <Text name="Address" w="fill" textAlign="right" size={13} font="Inter" weight={400} color="#CFE0EE">89 Pier Way, San Diego</Text>
          </Frame>
        </Frame>
        <Rectangle name="Card divider?" w="fill" h={1} bg="#2F5882" />
        <Text name="RSVP" w="fill" size={12} font="Inter" weight={600} color="#FFFFFF">RSVP to Tessa by July 10 · tessa@northwind.example · First round on us</Text>
      </Frame>
    </Frame>
  </Frame>
</Frame>
