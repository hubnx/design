<Frame name="Science fair poster" w={1056} h={1632} flex="col" p={56} gap={28} bg="#F4F7FB">
  <Frame name="Banner" w="fill" h="hug" flex="col" gap={18} p={40} rounded={28} bg="#0F172A">
    <Text name="Kicker?" w="fill" size={22} font="Titillium Web" weight={700} letterSpacing={3} color="#5EEAD4">WESTSIDE REGIONAL STEM SHOWCASE</Text>
    <Text name="Headline" w="fill" size={90} font="Space Grotesk" weight={700} lineHeight="96%" color="#F8FAFC">Science Fair 2026</Text>
    <Text name="Subhead?" w="fill" size={28} font="Titillium Web" weight={400} color="#CBD5E1">75 student projects in robotics, climate science and clean energy</Text>
    <Frame name="Date pill" w="hug" h="hug" px={28} py={14} rounded={999} bg="#1D4ED8">
      <Text name="Date text" size={24} font="Space Grotesk" weight={700} color="#FFFFFF">Sat, April 18 · 9:30 am – 4:00 pm</Text>
    </Frame>
  </Frame>
  <Frame name="Exhibits ⇄" w="fill" h="fill" flex="row" gap={28}>
    <Rectangle name="Exhibition photo?" w="fill" h="fill" rounded={24} bg={linearGradient([['#38BDF8', 0], ['#6366F1', 0.55], ['#1E1B4B', 1]], { transform: [[0.8, 0.6, 0], [-0.6, 0.8, 0.3]] })} />
    <Frame name="Schedule" w="fill" h="fill" flex="col" gap={18}>
      <Frame name="Track 1" w="fill" h="fill" flex="col" gap={6} justify="center" p={24} rounded={20} bg="#FFFFFF" stroke="#CBD5E1" strokeWidth={2}>
        <Text name="T1 time" w="fill" size={18} font="Titillium Web" weight={700} letterSpacing={2} color="#0D5C56">9:30 AM · MAIN HALL</Text>
        <Text name="T1 title" w="fill" size={28} font="Space Grotesk" weight={700} color="#0F172A">Doors open & booths</Text>
        <Text name="T1 note?" w="fill" size={20} font="Titillium Web" weight={400} color="#334155">Meet student teams across 75 exhibits</Text>
      </Frame>
      <Frame name="Track 2?" w="fill" h="fill" flex="col" gap={6} justify="center" p={24} rounded={20} bg="#FFFFFF" stroke="#CBD5E1" strokeWidth={2}>
        <Text name="T2 time" w="fill" size={18} font="Titillium Web" weight={700} letterSpacing={2} color="#0D5C56">11:30 AM · ARENA</Text>
        <Text name="T2 title" w="fill" size={28} font="Space Grotesk" weight={700} color="#0F172A">Live robotics trials</Text>
        <Text name="T2 note?" w="fill" size={20} font="Titillium Web" weight={400} color="#334155">Autonomous rover course and solar racers</Text>
      </Frame>
      <Frame name="Track 3?" w="fill" h="fill" flex="col" gap={6} justify="center" p={24} rounded={20} bg="#FFFFFF" stroke="#CBD5E1" strokeWidth={2}>
        <Text name="T3 time" w="fill" size={18} font="Titillium Web" weight={700} letterSpacing={2} color="#0D5C56">2:30 PM · STAGE</Text>
        <Text name="T3 title" w="fill" size={28} font="Space Grotesk" weight={700} color="#0F172A">Awards ceremony</Text>
        <Text name="T3 note?" w="fill" size={20} font="Titillium Web" weight={400} color="#334155">Scholarships and regional finals announced</Text>
      </Frame>
    </Frame>
  </Frame>
  <Frame name="Footer" w="fill" h="hug" flex="row" justify="between" items="center" px={32} py={24} rounded={18} bg="#FFFFFF" stroke="#CBD5E1" strokeWidth={2}>
    <Text name="Venue" size={24} font="Titillium Web" weight={600} color="#0F172A">Civic Science Hall · 88 Harbor Blvd</Text>
    <Text name="Entry?" size={24} font="Space Grotesk" weight={700} color="#0D5C56">Free entry · westsidefair.org</Text>
  </Frame>
</Frame>
