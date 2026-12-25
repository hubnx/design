<Frame name="Engagement party invitation" w={480} h={672} flex="col" p={24} bg="#F5EFE6">
  <Frame name="Invitation ⇄" w="fill" h="fill" flex="col" gap={16}>
    <Frame name="Photo row" w="fill" h="fill" flex="row" gap={12} items="center">
      <Rectangle name="Couple photo?" w="fill" h="fill" roundedTL={14} roundedTR={150} roundedBL={14} roundedBR={14} fills={[linearGradient([['#E8D5C4', 0], ['#D8C2B0', 0.5], ['#9FB3A1', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.5]] })]} />
      <Frame name="Ring decoration?" w="hug" h="hug" flex="col" justify="center" items="center" gap={8}>
        <Star name="Sparkle" points={4} innerRadius={0.35} w={20} h={20} bg="#7A4F25" />
        <Vector name="Rings" w={40} h={58} fillRule="evenodd" bg="#182920" d="M20 4A16 16 0 1 1 20 36A16 16 0 1 1 20 4Z M20 9A11 11 0 1 0 20 31A11 11 0 1 0 20 9Z M20 22A16 16 0 1 1 20 54A16 16 0 1 1 20 22Z M20 27A11 11 0 1 0 20 49A11 11 0 1 0 20 27Z" />
      </Frame>
    </Frame>
    <Frame name="Invitation copy" w="fill" h="hug" flex="col" gap={14} justify="center">
      <Frame name="Couple block" w="fill" h="hug" flex="col" gap={6}>
        <Text name="Event" w="fill" size={12} font="Montserrat" weight={700} letterSpacing="16%" color="#7A4F25">ENGAGEMENT PARTY</Text>
        <Text name="Couple names" w="fill" size={44} font="Playfair Display" weight={700} lineHeight="104%" color="#182920">Hannah &amp; Leo</Text>
        <Text name="Tagline?" w="fill" size={14} font="Playfair Display" italic weight={400} color="#4A4035">Champagne toasts, small plates, and music under the string lights.</Text>
      </Frame>
      <Rectangle name="Rule?" w="fill" h={1} bg="#CBBBA5" />
      <Frame name="Details" w="fill" h="hug" flex="row" gap={14} items="center">
        <Frame name="Date card" w="hug" h="hug" flex="col" px={16} py={14} gap={4} rounded={12} bg="#182920">
          <Text name="Date" size={20} font="Playfair Display" weight={700} color="#F5EFE6">Sat, Oct 16</Text>
          <Text name="Time" size={12} font="Montserrat" weight={600} color="#E8CFA3">6:00 – 10:00 pm</Text>
        </Frame>
        <Frame name="Venue and RSVP" w="fill" h="hug" flex="col" gap={3}>
          <Text name="Venue" w="fill" size={15} font="Montserrat" weight={700} color="#182920">The Conservatory Loft</Text>
          <Text name="Address" w="fill" size={13} font="Montserrat" weight={500} color="#4A4035">314 Alder St, Seattle</Text>
          <Text name="RSVP" w="fill" size={12} font="Montserrat" weight={600} color="#7A4F25">RSVP to Nora · (206) 555-0174</Text>
        </Frame>
      </Frame>
    </Frame>
  </Frame>
</Frame>
