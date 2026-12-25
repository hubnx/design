<Frame name="Fundraiser goal" w={1080} h={1080} flex="col" p={52} gap={26} bg="#F3F6F4">
  <Frame name="Campaign ⇄" w="fill" h="fill" flex="col" gap={26}>
    <Frame name="Hero ⇄" w="fill" h="fill" flex="row" gap={26}>
      <Rectangle name="Community photo?" w="fill" h="fill" rounded={24} bg={linearGradient([['#F3C29F', 0], ['#DE7E8D', 0.55], ['#7A3B5E', 1]], { transform: [[0.6, 0.8, 0], [-0.8, 0.6, 0.5]] })} />
      <Frame name="Goal card" w="fill" h="fill" flex="col" p={34} gap={18} rounded={24} bg="#961C42" justify="center">
        <Text name="Kicker?" w="fill" size={20} font="Inter" weight={700} letterSpacing={2} color="#FFE8EE">FUNDRAISER UPDATE</Text>
        <Text name="Raised amount" w="fill" size={68} font="Poppins" weight={800} lineHeight="98%" color="#FFFFFF">£20,000</Text>
        <Text name="Goal target" w="fill" size={28} font="Poppins" weight={600} color="#FFE8EE">raised of £25,000 goal · 80%</Text>
        <Frame name="Progress bar?" w="fill" h="hug" flex="row" gap={8}>
          <Frame name="Bar 1" w="fill" h="hug" flex="row" justify="center" py={8} rounded={999} bg="#F2B830"><Rectangle name="Height" w={2} h={2} /></Frame>
          <Frame name="Bar 2" w="fill" h="hug" flex="row" justify="center" py={8} rounded={999} bg="#F2B830"><Rectangle name="Height" w={2} h={2} /></Frame>
          <Frame name="Bar 3" w="fill" h="hug" flex="row" justify="center" py={8} rounded={999} bg="#F2B830"><Rectangle name="Height" w={2} h={2} /></Frame>
          <Frame name="Bar 4" w="fill" h="hug" flex="row" justify="center" py={8} rounded={999} bg="#F2B830"><Rectangle name="Height" w={2} h={2} /></Frame>
          <Frame name="Bar 5" w="fill" h="hug" flex="row" justify="center" py={8} rounded={999} bg="#64102A"><Rectangle name="Height" w={2} h={2} /></Frame>
        </Frame>
        <Text name="Deadline" w="fill" size={23} font="Inter" weight={600} color="#FFFFFF">12 days left · Closes 30 May</Text>
      </Frame>
    </Frame>
    <Frame name="Cause" w="fill" h="hug" flex="col" gap={10} justify="center">
      <Text name="Cause title" w="fill" size={50} font="Poppins" weight={700} lineHeight="108%" color="#182226">New Roof for Oakwood Youth Club</Text>
      <Text name="Cause story?" w="fill" size={26} font="Lora" weight={500} lineHeight="135%" color="#3D494F">Help 140 local kids keep their sports hall dry this winter.</Text>
    </Frame>
  </Frame>
  <Frame name="Donate bar" w="fill" h="hug" flex="row" justify="between" items="center" px={32} py={22} rounded={16} bg="#182226" gap={16}>
    <Text name="Donate URL" w="fill" size={26} font="Poppins" weight={700} color="#FFFFFF">oakwoodtrust.example/roof</Text>
    <Text name="Match offer" size={23} font="Inter" weight={700} color="#F2B830">Gifts matched up to £5,000</Text>
  </Frame>
</Frame>
