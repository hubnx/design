<Frame name="Blood drive poster" w={1056} h={1632} flex="col" p={56} gap={28} bg="#FFFFFF">
  <Frame name="Top strip" w="fill" h="hug" flex="row" justify="between" items="center" px={28} py={18} gap={16} rounded={14} bg="#B91C1C">
    <Text name="Host" size={21} font="Montserrat" weight={800} letterSpacing={2} color="#FFFFFF">HARBORVIEW MEDICAL CENTER</Text>
    <Text name="Entry" size={20} font="DM Sans" weight={700} color="#FFFFFF">Free to donate · Walk-ins welcome</Text>
  </Frame>
  <Frame name="Main ⇄" w="fill" h="fill" flex="col" gap={26}>
    <Frame name="Hero ⇄" w="fill" h="fill" flex="row" gap={26} items="stretch">
      <Rectangle name="Donor photo?" w="fill" h="fill" rounded={24} fills={[linearGradient([['#991B1B', 0], ['#DC2626', 0.48], ['#FECACA', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.35]] })]} />
      <Frame name="Headline panel" w="fill" h="fill" flex="col" p={34} gap={18} rounded={24} bg="#FEF2F2" justify="center">
        <Text name="Event name" w="fill" size={58} font="Montserrat" weight={800} lineHeight="104%" color="#991B1B">Community Blood Drive</Text>
        <Text name="Impact" w="fill" size={26} font="DM Sans" weight={700} lineHeight="130%" color="#0F172A">One pint can help up to three local patients.</Text>
        <Text name="Tagline?" w="fill" size={22} font="DM Sans" weight={400} lineHeight="140%" color="#334155">All blood types needed this month, especially O-negative and platelets.</Text>
      </Frame>
    </Frame>
    <Frame name="Details ⇄" w="fill" h="hug" flex="row" gap={22} items="stretch">
      <Frame name="When card" w="fill" h="hug" flex="col" p={28} gap={8} rounded={20} bg="#F1F5F9" justify="center">
        <Text name="When label" w="fill" size={17} font="Montserrat" weight={800} letterSpacing={2} color="#B91C1C">DATE &amp; HOURS</Text>
        <Text name="Date" w="fill" size={32} font="Montserrat" weight={800} color="#0F172A">Thursday, May 13</Text>
        <Text name="Hours" w="fill" size={22} font="DM Sans" weight={500} color="#334155">10:00 am – 4:30 pm</Text>
      </Frame>
      <Frame name="Where card" w="fill" h="hug" flex="col" p={28} gap={8} rounded={20} bg="#F1F5F9" justify="center">
        <Text name="Where label" w="fill" size={17} font="Montserrat" weight={800} letterSpacing={2} color="#B91C1C">LOCATION</Text>
        <Text name="Venue" w="fill" size={32} font="Montserrat" weight={800} color="#0F172A">Civic Hall, Room B</Text>
        <Text name="Address" w="fill" size={22} font="DM Sans" weight={500} color="#334155">510 Market St · Free parking</Text>
      </Frame>
    </Frame>
  </Frame>
  <Frame name="Prep note" w="fill" h="hug" flex="row" items="center" px={28} py={18} rounded={14} bg="#FEF2F2">
    <Text name="Eligibility" w="fill" size={20} font="DM Sans" weight={500} color="#991B1B">Bring photo ID, eat a full meal beforehand, and drink water. Refreshments provided.</Text>
  </Frame>
  <Frame name="Book bar" w="fill" h="hug" flex="row" justify="between" items="center" px={32} py={24} gap={16} rounded={18} bg="#0F172A">
    <Text name="Book online" size={24} font="Montserrat" weight={700} color="#FFFFFF">Book: harborviewblood.example</Text>
    <Text name="Book phone" size={24} font="DM Sans" weight={700} color="#FECACA">Call (503) 555-0148</Text>
  </Frame>
</Frame>
