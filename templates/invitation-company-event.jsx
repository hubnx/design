<Frame name="Company event invitation" w={480} h={672} flex="col" p={24} gap={14} bg="#F8FAFC">
  <Frame name="Brand bar" w="fill" h="hug" flex="row" justify="between" items="center" gap={12}>
    <Frame name="Company badge" w="hug" h="hug" px={10} py={4} rounded={6} bg="#0F172A">
      <Text name="Company" size={12} font="Titillium Web" weight={700} letterSpacing="14%" color="#5EEAD4">KESTREL LABS</Text>
    </Frame>
    <Text name="Event type" size={11} font="Inter" weight={700} letterSpacing="12%" color="#0F5954">ANNUAL SUMMIT</Text>
  </Frame>
  <Frame name="Invitation ⇄" w="fill" h="fill" flex="col" gap={14}>
    <Rectangle name="Venue photo?" w="fill" h="fill" rounded={12} fills={[linearGradient([['#16324A', 0], ['#2A6F7D', 0.55], ['#A7E6DD', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
    <Frame name="Summit content" w="fill" h="hug" flex="col" gap={14} justify="center">
      <Frame name="Title block" w="fill" h="hug" flex="col" gap={6}>
        <Rectangle name="Accent rule?" w={48} h={4} bg="#0D9488" />
        <Text name="Title" w="fill" size={38} font="Titillium Web" weight={700} lineHeight="104%" color="#0F172A">Building Faster Together</Text>
        <Text name="Tagline?" w="fill" size={13} font="Inter" weight={400} lineHeight="140%" color="#334155">Keynotes, live product demos, and an evening rooftop reception.</Text>
      </Frame>
      <Frame name="Details panel" w="fill" h="hug" flex="col" p={16} gap={10} rounded={12} bg="#0F172A">
        <Frame name="Meta row" w="fill" h="hug" flex="row" justify="between" items="center" gap={12}>
          <Frame name="Schedule" w="fill" h="hug" flex="col" gap={2}>
            <Text name="Date" w="fill" size={16} font="Titillium Web" weight={700} color="#FFFFFF">Wednesday, Sept 22</Text>
            <Text name="Time" w="fill" size={13} font="Inter" weight={500} color="#5EEAD4">9:00 am – 6:30 pm</Text>
          </Frame>
          <Frame name="Venue block" w="fill" h="hug" flex="col" gap={2} items="end">
            <Text name="Venue" w="fill" textAlign="right" size={15} font="Titillium Web" weight={700} color="#FFFFFF">Foundry Hall, Floor 4</Text>
            <Text name="Address" w="fill" textAlign="right" size={12} font="Inter" weight={400} color="#CBD5E1">400 Congress Ave, Denver</Text>
          </Frame>
        </Frame>
        <Rectangle name="Panel divider?" w="fill" h={1} bg="#1E293B" />
        <Frame name="Registration" w="fill" h="hug" flex="col" gap={3}>
          <Text name="Price" w="fill" size={12} font="Inter" weight={600} color="#5EEAD4">Free for partners · $45 general admission</Text>
          <Text name="Register" w="fill" size={12} font="Inter" weight={600} color="#FFFFFF">Register by Sept 14 at kestrellabs.example/summit</Text>
        </Frame>
      </Frame>
    </Frame>
  </Frame>
</Frame>
