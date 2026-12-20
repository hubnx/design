<Frame name="Before and after" w={1080} h={1080} flex="col" p={56} gap={40} bg="#F0F3EC">
  <Frame name="Restoration" w="fill" h="hug" flex="col" gap={12}>
    <Text name="Title" w="fill" size={88} font="Poppins" weight={700} letterSpacing="-5%" lineHeight="110%" color="#103D34">One chair, two lives</Text>
    <Text name="Process?" w="fill" size={34} font="Inter" weight={400} color="#365C52">We stripped the paint and oiled the oak.</Text>
  </Frame>
  <Frame name="Comparison ⇄" w="fill" h="fill" flex="row" gap={24}>
    <Frame name="Painted chair" w="fill" h="fill" flex="col" gap={20}>
      <Rectangle name="Before photo" w="fill" h="fill" rounded={20} fills={[linearGradient([['#B6C4C2', 0], ['#DDE3D9', 1]], { transform: [[0.5, 0.5, 0], [-0.5, 0.5, 0.5]] })]} />
      <Frame name="Old finish" w="fill" h="hug" flex="row" gap={16} py={16} px={24} items="center" rounded={20} bg="#D4E0DC">
        <Text name="Before" w="fill" size={38} font="Poppins" weight={600} color="#103D34">Before</Text>
        <Text name="Old finish date" size={26} font="Inter" weight={500} color="#365C52">Mar 3</Text>
      </Frame>
    </Frame>
    <Frame name="Oiled chair" w="fill" h="fill" flex="col" gap={20}>
      <Rectangle name="After photo" w="fill" h="fill" rounded={20} fills={[linearGradient([['#FBE3B7', 0], ['#D8A271', 1]], { transform: [[0.5, 0.5, 0], [-0.5, 0.5, 0.5]] })]} />
      <Frame name="New finish" w="fill" h="hug" flex="row" gap={16} py={16} px={24} items="center" rounded={20} bg="#103D34">
        <Text name="After" w="fill" size={38} font="Poppins" weight={600} color="#FFFFFF">After</Text>
        <Text name="New finish date" size={26} font="Inter" weight={500} color="#E2F4E9">Mar 9</Text>
      </Frame>
    </Frame>
  </Frame>
</Frame>
