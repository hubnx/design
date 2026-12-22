<Frame name="Recycling guide poster" w={1056} h={1632} flex="col" p={44} gap={20} bg="#F7FFF4">
  <Frame name="Sorting guide ⇄" w="fill" h="fill" flex="col" gap={20}>
    <Frame name="Blue bin" w="fill" h="fill" flex="col" justify="center" px={40} py={30} gap={14} rounded={40} bg="#153F32">
      <Text name="Title" w="fill" size={86} font="Poppins" weight={700} lineHeight="112%" color="#F7FFF4">Blue bin recycling</Text>
      <Rectangle name="Bin photo?" w="fill" h="fill" rounded={20} bg={linearGradient([['#A7CDFF', 0], ['#BEEBE2', 0.54], ['#D6F29A', 1]], { transform: [[0.8, 0.6, 0], [-0.6, 0.8, 0.3]] })} />
      <Text name="Preparation" w="fill" size={36} font="Montserrat" weight={600} color="#D6F29A">Empty. Rinse. No bags.</Text>
    </Frame>
    <Frame name="What goes where ⇄" w="fill" h="fill" flex="row" gap={20} justify="center">
      <Frame name="Accepted" w="fill" h="fill" flex="col" justify="center" gap={10} px={40} py={24} rounded={40} bg="#D6F29A">
        <Text name="Include" w="fill" size={54} font="Poppins" weight={700} color="#153F32">Recycle</Text>
        <Text name="Materials" w="fill" size={34} font="Montserrat" weight={500} color="#153F32">Paper{"\n"}Flattened cardboard{"\n"}Metal cans{"\n"}Plastic bottles</Text>
      </Frame>
      <Frame name="Rejected" w="fill" h="fill" flex="col" justify="center" gap={10} px={40} py={24} rounded={40} bg="#FFE1BA">
        <Text name="Exclude" w="fill" size={54} font="Poppins" weight={700} color="#6A2E12">Keep out</Text>
        <Text name="Exceptions" w="fill" size={34} font="Montserrat" weight={500} color="#51250F">Food scraps{"\n"}Glass and foam{"\n"}Batteries{"\n"}Plastic wrap</Text>
      </Frame>
    </Frame>
  </Frame>
  <Frame name="Collection" w="fill" h="hug" flex="col" px={40} py={24} gap={8} rounded={40} bg="#C2E0FF">
    <Text name="Pickup" w="fill" size={36} font="Poppins" weight={700} color="#143969">Brookfield · Free pickup on Fridays</Text>
    <Text name="Set out" w="fill" size={30} font="Montserrat" weight={500} color="#143969">Set your bin at the curb by 7 am, starting Jan 8, 2027.</Text>
  </Frame>
</Frame>
