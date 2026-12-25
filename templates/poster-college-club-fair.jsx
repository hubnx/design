<Frame name="College club fair poster" w={1056} h={1632} flex="col" p={52} gap={24} bg="#F8FAFF">
  <Frame name="Top grid ⇄" w="fill" h="fill" flex="col" gap={24}>
    <Frame name="Hero card" w="fill" h="hug" flex="col" p={40} gap={14} rounded={28} bg="#1D4ED8" justify="center">
      <Text name="Campus" w="fill" size={21} font="Titillium Web" weight={700} letterSpacing={3} color="#FDE047">NORTHGATE UNIVERSITY STUDENT UNION</Text>
      <Text name="Event name" w="fill" size={88} font="Poppins" weight={800} lineHeight="96%" color="#FFFFFF">Fall Club Fair</Text>
      <Text name="Entry" w="fill" size={25} font="Titillium Web" weight={700} color="#FDE047">Free admission · Open to all students · 85+ campus clubs</Text>
    </Frame>
    <Rectangle name="Quad photo?" w="fill" h="fill" rounded={28} fills={[linearGradient([['#1D4ED8', 0], ['#BE185D', 0.5], ['#FDE047', 1]], { transform: [[0.8, 0.6, 0], [-0.6, 0.8, 0.25]] })]} />
  </Frame>
  <Frame name="Info bento ⇄" w="fill" h="hug" flex="row" gap={22}>
    <Frame name="When card" w="fill" h="hug" flex="col" p={28} gap={6} rounded={24} bg="#FDE047">
      <Text name="When label" w="fill" size={18} font="Titillium Web" weight={700} letterSpacing={2} color="#0F1F4B">DATE &amp; TIME</Text>
      <Text name="Date" w="fill" size={32} font="Poppins" weight={800} color="#0F1F4B">Wednesday, Sept 15</Text>
      <Text name="Hours" w="fill" size={22} font="Titillium Web" weight={600} color="#0F1F4B">11:00 am – 3:30 pm</Text>
    </Frame>
    <Frame name="Where card" w="fill" h="hug" flex="col" p={28} gap={6} rounded={24} bg="#E0ECFF">
      <Text name="Where label" w="fill" size={18} font="Titillium Web" weight={700} letterSpacing={2} color="#1E40AF">LOCATION &amp; SIGN-UP</Text>
      <Text name="Venue" w="fill" size={32} font="Poppins" weight={800} color="#0F1F4B">Founders Quad</Text>
      <Text name="Contact" w="fill" size={22} font="Titillium Web" weight={700} color="#1E40AF">northgate.example/clubs</Text>
    </Frame>
  </Frame>
  <Frame name="Club tags?" w="fill" h="hug" flex="row" justify="between" items="center" gap={14}>
    <Frame name="Tag 1" w="fill" h="hug" flex="row" px={16} py={14} rounded={999} bg="#BE185D" items="center" justify="center">
      <Text name="T1" size={20} font="Poppins" weight={700} color="#FFFFFF">Robotics</Text>
    </Frame>
    <Frame name="Tag 2" w="fill" h="hug" flex="row" px={16} py={14} rounded={999} bg="#0F1F4B" items="center" justify="center">
      <Text name="T2" size={20} font="Poppins" weight={700} color="#FFFFFF">Campus Radio</Text>
    </Frame>
    <Frame name="Tag 3" w="fill" h="hug" flex="row" px={16} py={14} rounded={999} bg="#1D4ED8" items="center" justify="center">
      <Text name="T3" size={20} font="Poppins" weight={700} color="#FFFFFF">Ceramics</Text>
    </Frame>
    <Frame name="Tag 4" w="fill" h="hug" flex="row" px={16} py={14} rounded={999} bg="#E0ECFF" items="center" justify="center">
      <Text name="T4" size={20} font="Poppins" weight={700} color="#0F1F4B">Debate</Text>
    </Frame>
  </Frame>
  <Text name="Tagline?" w="fill" textAlign="center" size={22} font="Titillium Web" weight={600} color="#0F1F4B">Meet club leaders, grab free iced coffee, and try a hands-on workshop on the spot.</Text>
</Frame>
