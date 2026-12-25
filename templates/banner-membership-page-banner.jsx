<Frame name="Membership page banner" w={1600} h={500} flex="col" px={48} py={36} bg="#2E1A47" justify="center">
  <Frame name="Band ⇄" w="fill" h="fill" flex="row" gap={40} items="center">
    <Frame name="Editorial" w="fill" h="fill" flex="col" gap={18} justify="center">
      <Rectangle name="Club photo?" w="fill" h="fill" rounded={18} fills={[linearGradient([['#6EE7B7', 0], ['#8B5CF6', 0.52], ['#4C1D95', 1]], { transform: [[0.5, 0.5, 0], [-0.5, 0.5, 0.5]] })]} />
      <Text name="Club name" w="fill" size={54} font="Montserrat" weight={900} lineHeight="98%" letterSpacing="-1%" color="#FFFFFF">THE CADENCE CLUB</Text>
      <Text name="Pitch?" w="fill" size={19} font="DM Sans" weight={400} lineHeight="140%" color="#E2D9F3">Quarterly print issues, curated GPX routes and group rides with local chapters.</Text>
    </Frame>
    <Frame name="Tier card" w="fill" h="fill" flex="col" px={36} py={24} gap={12} rounded={24} bg="#F6F3FC" justify="center">
      <Text name="Plan kicker" w="fill" size={14} font="Montserrat" weight={800} letterSpacing="12%" color="#5B21B6">ANNUAL &amp; MONTHLY MEMBERSHIP</Text>
      <Text name="Price" w="fill" size={44} font="Montserrat" weight={900} lineHeight="104%" color="#2E1A47">From $8/month</Text>
      <Text name="Terms" w="fill" size={19} font="DM Sans" weight={600} color="#4C1D95">Cancel anytime · 4 print issues a year</Text>
      <Frame name="Join button" w="hug" h="hug" px={22} py={12} rounded={999} bg="#2E1A47">
        <Text name="Join CTA" size={18} font="DM Sans" weight={700} color="#6EE7B7">Join at cadenceclub.example/join</Text>
      </Frame>
    </Frame>
  </Frame>
</Frame>
