<Frame name="Behind the scenes" w={1080} h={1080} flex="col" p={48} gap={28} bg="#1C1B19">
  <Frame name="Studio reel ⇄" w="fill" h="fill" flex="col" gap={28}>
    <Rectangle name="Main studio photo?" w="fill" h="fill" rounded={24} bg={linearGradient([['#D8C3A5', 0], ['#B8926A', 0.55], ['#6F523B', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.5]] })} />
    <Frame name="Story" w="fill" h="hug" flex="col" gap={20} justify="center">
      <Frame name="Heading" w="fill" h="hug" flex="col" gap={10}>
        <Text name="Studio name" w="fill" size={22} font="Montserrat" weight={800} letterSpacing="10%" color="#F2A68D">ALDER PRESS · GLASGOW</Text>
        <Text name="Headline" w="fill" size={52} font="Montserrat" weight={800} lineHeight="106%" letterSpacing="-2%" color="#F4EFE6">Inking the 1962 press for autumn stationery</Text>
      </Frame>
      <Frame name="Open studio" w="fill" h="hug" flex="row" items="center" gap={20} p={24} rounded={18} bg="#2B2825">
        <Rectangle name="Detail photo?" w={116} h={116} rounded={14} bg={linearGradient([['#E8B89A', 0], ['#C97B59', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.5]] })} />
        <Frame name="Visit copy" w="fill" h="hug" flex="col" gap={8}>
          <Text name="Visit info" w="fill" size={26} font="Montserrat" weight={700} lineHeight="120%" color="#F4EFE6">Open studio · Sat, Oct 24 · 11 am–4 pm</Text>
          <Text name="Studio address" w="fill" size={22} font="Lora" weight={500} color="#D6CEC0">Unit 4, Barras Yard · Free entry</Text>
        </Frame>
      </Frame>
      <Frame name="Footnotes?" w="fill" h="hug" flex="row" justify="between" items="center" gap={16}>
        <Text name="Studio note?" w="fill" size={22} font="Lora" weight={400} color="#D6CEC0">Hand-mixed pine ink, 300 cotton sheets before noon.</Text>
        <Text name="Handwritten kicker?" size={34} font="Caveat" weight={700} color="#F2A68D">Behind the press</Text>
      </Frame>
    </Frame>
  </Frame>
</Frame>
